-- Hourly editions: on the hour, the poster freezes, is saved, and starts over.

create table public.editions (
  id int primary key,
  cells jsonb not null,
  stats jsonb not null default '{}',
  frozen_at timestamptz not null default now()
);
alter table public.editions enable row level security;
create policy "read editions" on public.editions for select to anon, authenticated using (true);

create table public.edition_state (
  id boolean primary key default true check (id),
  current int not null default 1,
  started_at timestamptz not null default now()
);
alter table public.edition_state enable row level security;
create policy "read edition state" on public.edition_state for select to anon, authenticated using (true);
insert into public.edition_state default values;

create or replace function public.seed_cells() returns void
language sql security definer set search_path = public as $$
  delete from cells;
  insert into cells (key, motif, glyph, bg, fg, author) values
    ('0', 'star',  null, 'blue',   'pink',   'nobody'),
    ('1', null,    'R',  'pink',   'green',  'nobody'),
    ('2', 'eye',   null, 'red',    'yellow', 'nobody'),
    ('3', 'burst', null, 'yellow', 'red',    'nobody'),
    ('4', null,    '?',  'black',  'white',  'nobody'),
    ('5', 'stripes', null, 'green', 'white', 'nobody');
$$;

create or replace function public.freeze_edition() returns void
language plpgsql security definer set search_path = public as $$
declare
  st public.edition_state;
  m record;
begin
  select * into st from edition_state for update;

  -- Pending commands never land: mark them on the cell they were aiming at.
  update cells c set note = '⊠ frozen in line' from commands q
    where q.status = 'pending' and c.key = leaf_of(q.target);
  update commands set status = 'destroyed' where status = 'pending';
  perform pgmq.purge_queue('commands');

  insert into editions (id, cells, stats, frozen_at)
  values (st.current,
          (select coalesce(jsonb_agg(to_jsonb(c) order by c.key), '[]') from cells c),
          jsonb_build_object(
            'painters', (select count(distinct actor_name) from events where created_at >= st.started_at and kind = 'queued'),
            'commands', (select count(*) from events where created_at >= st.started_at and kind = 'queued'),
            'landed',   (select count(*) from events where created_at >= st.started_at and kind = 'applied'),
            'shot',     (select count(*) from events where created_at >= st.started_at and kind = 'destroyed')),
          now());
  insert into events (kind, data) values ('frozen', jsonb_build_object('edition', st.current));

  perform seed_cells();
  update edition_state set current = st.current + 1, started_at = now();
  perform emit('frozen', jsonb_build_object('edition', st.current));
end $$;

revoke execute on function public.freeze_edition() from public, anon, authenticated;
revoke execute on function public.seed_cells() from public, anon, authenticated;

select cron.schedule('chaos-freeze', '0 * * * *', 'select public.freeze_edition()');
