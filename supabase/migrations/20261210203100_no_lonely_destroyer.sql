-- A Destroyer with nobody else around has nothing to do. Only deal Destroyers when others are active.

create or replace function public.active_others(p_name text, p_window interval) returns int
language sql stable security definer set search_path = public as $$
  select count(distinct actor_name)::int from events
  where created_at > now() - p_window and actor_name is not null and actor_name <> coalesce(p_name, '');
$$;

create or replace function public.join_game() returns public.participants
language plpgsql security definer set search_path = public as $$
declare
  me public.participants;
  animals text[] := array['Otter','Raccoon','Owl','Cat','Fox','Squirrel','Seal','Crow','Moth','Toad','Panda','Heron'];
  r text := random_role();
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into me from participants where id = auth.uid();
  if found then return me; end if;
  if r = 'destroyer' and active_others(null, interval '2 minutes') = 0 then r := 'maker'; end if;
  insert into participants (id, name, role)
  values (auth.uid(),
          animals[1 + floor(random() * array_length(animals, 1))::int] || ' #' || (10 + floor(random() * 90))::int,
          r)
  returning * into me;
  insert into events (kind, actor_name, data) values ('join', me.name, jsonb_build_object('role', me.role));
  return me;
end $$;

create or replace function public.shuffle_roles() returns void
language plpgsql security definer set search_path = public as $$
declare lonely boolean := active_others(null, interval '3 minutes') < 2;
begin
  update participants p set role = case when s.r = 'destroyer' and lonely then 'maker' else s.r end, last_destroy_at = null
  from (select id, random_role() as r from participants) s where s.id = p.id;
  insert into events (kind, data) values ('shuffle', '{}');
  perform emit('shuffle', jsonb_build_object('at', now()));
end $$;

-- A lonely Destroyer can step down to a useful role.
create or replace function public.leave_destroyer() returns public.participants
language plpgsql security definer set search_path = public as $$
declare me public.participants;
begin
  select * into me from participants where id = auth.uid();
  if not found or me.role <> 'destroyer' then return me; end if;
  if exists (select 1 from commands where status = 'pending' and actor <> me.id)
     or active_others(me.name, interval '90 seconds') > 0 then
    return me;
  end if;
  update participants set role = case when random() < 0.5 then 'maker' else 'painter' end
  where id = me.id returning * into me;
  return me;
end $$;

revoke execute on function public.shuffle_roles() from public, anon, authenticated;
