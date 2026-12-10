-- Chaos Painter: a shared poster where every change waits in a queue.

create extension if not exists pgmq;
create extension if not exists pg_cron;

select pgmq.create('commands');

-- Players -------------------------------------------------------------------
create table public.participants (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null,
  role text not null check (role in ('maker', 'painter', 'destroyer')),
  last_destroy_at timestamptz,
  created_at timestamptz not null default now()
);

-- Poster cells: a tree. Base keys '0'..'5'; children '<key>.0', '<key>.1'.
create table public.cells (
  key text primary key,
  parent text,
  split boolean not null default false,
  motif text,
  glyph text,
  photo_url text,
  bg text not null default 'white',
  fg text not null default 'black',
  pattern text,
  outline int not null default 0,
  rotate int not null default 0,
  frame boolean not null default false,
  duotone boolean not null default false,
  shield int not null default 0,
  note text,
  author text,
  born_at timestamptz not null default now()
);

-- Mirror of queued commands, so everyone can see the conveyor belt.
create table public.commands (
  id bigint generated always as identity primary key,
  msg_id bigint,
  actor uuid not null references public.participants(id),
  actor_name text not null,
  kind text not null check (kind in ('make', 'paint')),
  target text not null,
  payload jsonb not null default '{}',
  status text not null default 'pending' check (status in ('pending', 'applied', 'destroyed')),
  execute_at timestamptz not null,
  created_at timestamptz not null default now()
);

-- Event log: every thing that ever happened. Used for replay and stats.
create table public.events (
  id bigint generated always as identity primary key,
  kind text not null,
  actor_name text,
  target text,
  data jsonb not null default '{}',
  created_at timestamptz not null default now()
);

alter table public.participants enable row level security;
alter table public.cells enable row level security;
alter table public.commands enable row level security;
alter table public.events enable row level security;

-- Everyone signed in (anonymous included) can read. Nobody can write directly:
-- all writes go through the security definer functions below.
create policy "read participants" on public.participants for select to authenticated using (true);
create policy "read cells" on public.cells for select to anon, authenticated using (true);
create policy "read commands" on public.commands for select to anon, authenticated using (true);
create policy "read events" on public.events for select to anon, authenticated using (true);

-- Helpers -------------------------------------------------------------------
create or replace function public.random_role() returns text
language sql volatile as $$
  select case
    when r < 0.5 then 'maker'
    when r < 0.8 then 'painter'
    else 'destroyer' end
  from (select random() as r) s;
$$;

create or replace function public.emit(event text, payload jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform realtime.send(payload, event, 'poster', true);
end $$;

-- Join: create or return the caller's player --------------------------------
create or replace function public.join_game() returns public.participants
language plpgsql security definer set search_path = public as $$
declare
  me public.participants;
  animals text[] := array['Otter','Raccoon','Owl','Cat','Fox','Squirrel','Seal','Crow','Moth','Toad','Panda','Heron'];
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into me from participants where id = auth.uid();
  if found then return me; end if;
  insert into participants (id, name, role)
  values (auth.uid(),
          animals[1 + floor(random() * array_length(animals, 1))::int] || ' #' || (10 + floor(random() * 90))::int,
          random_role())
  returning * into me;
  insert into events (kind, actor_name, data) values ('join', me.name, jsonb_build_object('role', me.role));
  return me;
end $$;

-- Find the leaf a command should land on (a cell may have split meanwhile).
create or replace function public.leaf_of(k text) returns text
language plpgsql stable set search_path = public as $$
declare c public.cells;
begin
  loop
    select * into c from cells where key = k;
    if not found or not c.split then return k; end if;
    k := k || '.1';
  end loop;
end $$;

-- Enqueue a command (maker or painter). It lands after a delay. ----------------
create or replace function public.enqueue(p_kind text, p_target text, p_payload jsonb) returns bigint
language plpgsql security definer set search_path = public as $$
declare
  me public.participants;
  c public.cells;
  delay int;
  mid bigint;
  cid bigint;
begin
  select * into me from participants where id = auth.uid();
  if not found then raise exception 'Join first'; end if;
  if p_kind = 'make' and me.role <> 'maker' then
    raise exception 'You are a %. Only makers can make tiles.', upper(me.role);
  end if;
  if p_kind = 'paint' and me.role <> 'painter' then
    raise exception 'You are a %. Only painters can paint.', upper(me.role);
  end if;
  if p_kind not in ('make', 'paint') then raise exception 'Unknown command'; end if;
  if p_kind = 'make' and char_length(coalesce(p_payload->>'glyph', '')) > 3 then
    raise exception 'Glyphs are 3 characters max';
  end if;
  if (select count(*) from commands where actor = me.id and status = 'pending') >= 3 then
    raise exception 'You already have 3 commands in the queue';
  end if;

  select * into c from cells where key = leaf_of(p_target);
  if not found then raise exception 'No such cell'; end if;
  -- Painted cells are shielded: overwriting them takes longer.
  delay := 8 + case when p_kind = 'make' then 4 * c.shield else 0 end;

  insert into commands (actor, actor_name, kind, target, payload, execute_at)
  values (me.id, me.name, p_kind, p_target, p_payload, now() + make_interval(secs => delay))
  returning id into cid;

  select pgmq.send('commands', jsonb_build_object('command_id', cid), delay) into mid;
  update commands set msg_id = mid where id = cid;

  insert into events (kind, actor_name, target, data)
  values ('queued', me.name, p_target, jsonb_build_object('command', cid, 'kind', p_kind, 'payload', p_payload, 'delay', delay));
  perform emit('queued', jsonb_build_object('id', cid, 'actor', me.name, 'kind', p_kind, 'target', p_target, 'delay', delay));
  return cid;
end $$;

-- Destroy a pending command (destroyer only, 12s cooldown). -------------------
create or replace function public.destroy(p_command bigint) returns void
language plpgsql security definer set search_path = public as $$
declare
  me public.participants;
  cmd public.commands;
begin
  select * into me from participants where id = auth.uid();
  if not found then raise exception 'Join first'; end if;
  if me.role <> 'destroyer' then
    raise exception 'You are a %. Only destroyers can destroy.', upper(me.role);
  end if;
  if me.last_destroy_at is not null and me.last_destroy_at > now() - interval '12 seconds' then
    raise exception 'Reloading: % s left',
      ceil(extract(epoch from (me.last_destroy_at + interval '12 seconds' - now())))::int;
  end if;
  select * into cmd from commands where id = p_command for update;
  if not found or cmd.status <> 'pending' then raise exception 'Too late. That command is gone.'; end if;

  perform pgmq.delete('commands', cmd.msg_id);
  update commands set status = 'destroyed' where id = cmd.id;
  update participants set last_destroy_at = now() where id = me.id;
  update cells set note = '*shot down by ' || me.name || ' ' || to_char(now() at time zone 'Asia/Seoul', 'HH24:MI')
    where key = leaf_of(cmd.target);

  insert into events (kind, actor_name, target, data)
  values ('destroyed', me.name, cmd.target, jsonb_build_object('command', cmd.id, 'victim', cmd.actor_name));
  perform emit('destroyed', jsonb_build_object('id', cmd.id, 'by', me.name, 'victim', cmd.actor_name, 'target', cmd.target));
end $$;

-- Apply one command to the poster. ------------------------------------------
create or replace function public.apply_command(cmd public.commands) returns void
language plpgsql security definer set search_path = public as $$
declare
  k text := leaf_of(cmd.target);
  c public.cells;
  p jsonb := cmd.payload;
  depth int;
  tool text;
begin
  select * into c from cells where key = k for update;
  if cmd.kind = 'make' then
    depth := array_length(string_to_array(k, '.'), 1) - 1;
    if (c.motif is not null or c.photo_url is not null or c.glyph is not null) and depth < 3 then
      -- Occupied: split. Old tile keeps half, new tile takes the other half.
      insert into cells (key, parent, motif, glyph, photo_url, bg, fg, pattern, outline, rotate, frame, duotone, shield, note, author, born_at)
      values (k || '.0', k, c.motif, c.glyph, c.photo_url, c.bg, c.fg, c.pattern, c.outline, c.rotate, c.frame, c.duotone, c.shield, c.note, c.author, c.born_at);
      insert into cells (key, parent, motif, glyph, photo_url, bg, fg, author)
      values (k || '.1', k, p->>'motif', nullif(p->>'glyph', ''), p->>'photo_url',
              coalesce(p->>'bg', 'yellow'), coalesce(p->>'fg', 'black'), cmd.actor_name);
      update cells set split = true where key = k;
      k := k || '.1';
    else
      update cells set motif = p->>'motif', glyph = nullif(p->>'glyph', ''), photo_url = p->>'photo_url',
        bg = coalesce(p->>'bg', 'yellow'), fg = coalesce(p->>'fg', 'black'),
        pattern = null, outline = 0, rotate = 0, frame = false, duotone = false, shield = 0,
        note = '*overwrote ' || coalesce(c.author, 'nobody'), author = cmd.actor_name, born_at = now()
      where key = k;
    end if;
  else
    tool := p->>'tool';
    update cells set
      bg = case when tool = 'color' then coalesce(p->>'bg', bg) else bg end,
      fg = case when tool = 'color' then coalesce(p->>'fg', fg) else fg end,
      pattern = case when tool = 'pattern' then nullif(p->>'value', 'none') else pattern end,
      outline = case when tool = 'outline' then (outline + 1) % 4 else outline end,
      rotate = case when tool = 'rotate' then (rotate + 90) % 360 else rotate end,
      frame = case when tool = 'frame' then not frame else frame end,
      duotone = case when tool = 'duotone' then not duotone else duotone end,
      shield = least(shield + 1, 2)
    where key = k;
  end if;

  update commands set status = 'applied' where id = cmd.id;
  insert into events (kind, actor_name, target, data)
  values ('applied', cmd.actor_name, k, jsonb_build_object('command', cmd.id, 'kind', cmd.kind, 'payload', p));
  perform emit('applied', jsonb_build_object('id', cmd.id, 'actor', cmd.actor_name, 'kind', cmd.kind, 'target', k));
end $$;

-- Drain every message whose delay has passed. Runs every second via pg_cron.
create or replace function public.apply_due() returns int
language plpgsql security definer set search_path = public as $$
declare
  m record;
  cmd public.commands;
  n int := 0;
begin
  for m in select * from pgmq.read('commands', 30, 50) loop
    select * into cmd from commands where id = (m.message->>'command_id')::bigint for update;
    if found and cmd.status = 'pending' then
      perform apply_command(cmd);
      n := n + 1;
    end if;
    perform pgmq.archive('commands', m.msg_id);
  end loop;
  return n;
end $$;

-- Every 3 minutes, everyone gets a new role.
create or replace function public.shuffle_roles() returns void
language plpgsql security definer set search_path = public as $$
begin
  update participants set role = random_role(), last_destroy_at = null;
  insert into events (kind, data) values ('shuffle', '{}');
  perform emit('shuffle', jsonb_build_object('at', now()));
end $$;

revoke execute on function public.apply_command(public.commands) from public, anon, authenticated;
revoke execute on function public.shuffle_roles() from public, anon, authenticated;
revoke execute on function public.emit(text, jsonb) from public, anon, authenticated;
grant execute on function public.apply_due() to authenticated;

select cron.schedule('chaos-apply-due', '1 seconds', 'select public.apply_due()');
select cron.schedule('chaos-shuffle', '*/3 * * * *', 'select public.shuffle_roles()');

-- Realtime Authorization: only signed-in players may join the private 'poster' channel.
create policy "players receive poster broadcasts" on realtime.messages
  for select to authenticated using (realtime.topic() = 'poster');
create policy "players share presence" on realtime.messages
  for insert to authenticated with check (realtime.topic() = 'poster' and realtime.messages.extension = 'presence');

-- Storage: photo tiles.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', true, 5242880, array['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
on conflict (id) do nothing;
create policy "players upload photos" on storage.objects
  for insert to authenticated with check (bucket_id = 'photos');

-- The blank poster: six base cells.
insert into cells (key, motif, glyph, bg, fg, author) values
  ('0', 'star',  null, 'blue',   'pink',   'nobody'),
  ('1', null,    'R',  'pink',   'green',  'nobody'),
  ('2', 'eye',   null, 'red',    'yellow', 'nobody'),
  ('3', 'burst', null, 'yellow', 'red',    'nobody'),
  ('4', null,    '?',  'black',  'white',  'nobody'),
  ('5', 'stripes', null, 'green', 'white', 'nobody');
