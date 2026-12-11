-- Private storage for anonymous, short-lived teaching sessions. Only the Edge function
-- calls the invoker RPC as service_role; browser clients never receive that key.
create schema keyring_weather_class;
revoke all on schema keyring_weather_class from public, anon, authenticated;
grant usage on schema keyring_weather_class to service_role;

create table keyring_weather_class.rooms (
  code text primary key,
  owner_hash text unique not null,
  stage smallint not null default 0 check (stage between 0 and 4),
  opened smallint not null default 0 check (opened between 0 and 4),
  revision bigint not null default 1,
  expires_at timestamptz not null default (now() + interval '24 hours'),
  closed boolean not null default false
);
create index keyring_class_expiry on keyring_weather_class.rooms(expires_at);
create table keyring_weather_class.teams (
  code text not null references keyring_weather_class.rooms on delete cascade,
  num int not null,
  actor_hash text not null,
  sensor jsonb not null,
  sent_at timestamptz,
  review jsonb,
  receipt jsonb,
  primary key(code,num),
  unique(code,actor_hash)
);
alter table keyring_weather_class.rooms enable row level security;
alter table keyring_weather_class.teams enable row level security;
revoke all on all tables in schema keyring_weather_class from public, anon, authenticated;
grant select, insert, update, delete on all tables in schema keyring_weather_class to service_role;

create or replace function public.keyring_weather_action(p_action text,p_code text,p_actor text,p_data jsonb)
returns jsonb language plpgsql security invoker set search_path = ''
as $$
declare
  r keyring_weather_class.rooms;
  t keyring_weather_class.teams;
  chosen keyring_weather_class.teams;
  roster jsonb;
  ticket jsonb;
  next_num int;
  target int;
  is_teacher boolean;
  changed boolean := false;
begin
  if p_actor !~ '^[a-f0-9]{64}$' or p_actor is null then raise exception 'AUTH'; end if;
  if p_action = 'create' then
    delete from keyring_weather_class.rooms where expires_at <= now();
    loop
      select * into r from keyring_weather_class.rooms where owner_hash = p_actor;
      exit when found;
      insert into keyring_weather_class.rooms(code,owner_hash)
        values(upper(left(replace(gen_random_uuid()::text,'-',''),7)),p_actor)
        on conflict do nothing returning * into r;
      exit when found;
    end loop;
  elsif p_action = 'state' then
    select * into r from keyring_weather_class.rooms where code=p_code;
  else
    select * into r from keyring_weather_class.rooms where code=p_code for update;
  end if;
  if r.code is null or r.expires_at <= now() then raise exception 'NO_ROOM'; end if;
  is_teacher := r.owner_hash = p_actor;
  select * into t from keyring_weather_class.teams where code=r.code and actor_hash=p_actor;
  if r.closed and p_action not in ('state','close') then raise exception 'CLOSED'; end if;
  if p_action='join' and t.num is null and not is_teacher then
    select coalesce(max(num),0)+1 into next_num from keyring_weather_class.teams where code=r.code;
    if next_num > 120 then raise exception 'FULL_ROOM'; end if;
    insert into keyring_weather_class.teams(code,num,actor_hash,sensor)
      values(r.code,next_num,p_actor,p_data->'catalog'->((next_num-1) % jsonb_array_length(p_data->'catalog'))) returning * into t;
    changed := true;
  end if;
  if not is_teacher and t.num is null then raise exception 'AUTH'; end if;
  if p_action in ('stage','close') and not is_teacher then raise exception 'AUTH'; end if;
  if p_action in ('send','review','request') and t.num is null then raise exception 'AUTH'; end if;

  case p_action
  when 'stage' then
    target := (p_data->>'stage')::int;
    if target is null or target not between 0 and 4 then raise exception 'INPUT'; end if;
    if target <> r.stage then
      if (p_data->>'from')::int is distinct from r.stage or target > r.opened+1 then raise exception 'STALE'; end if;
      r.stage := target; r.opened := greatest(r.opened,target); changed := true;
    end if;
  when 'close' then
    r.closed := true; changed := true;
  when 'send' then
    if r.opened<1 then raise exception 'LOCKED'; end if;
    if (p_data->>'time') is distinct from '10:00' or
       (p_data->'temperature') is distinct from (t.sensor->'temperature') or
       (p_data->'humidity') is distinct from (t.sensor->'humidity') then raise exception 'READINGS'; end if;
    if t.sent_at is null then
      update keyring_weather_class.teams set sent_at=clock_timestamp() where code=r.code and num=t.num returning * into t;
      changed := true;
    end if;
  when 'review' then
    if r.opened<2 or t.sent_at is null then raise exception 'NEED_SEND'; end if;
    if coalesce(p_data->>'decision','') not in ('publish','hold') or
       length(btrim(coalesce(p_data->>'reason',''))) not between 1 and 160 then raise exception 'INPUT'; end if;
    if t.review is distinct from p_data then
      update keyring_weather_class.teams set review=p_data where code=r.code and num=t.num returning * into t;
      changed := true;
    end if;
  when 'request' then
    if r.opened<3 or t.review is null then raise exception 'NEED_REVIEW'; end if;
    target := (p_data->>'team')::int;
    if target=0 then
      if exists(select 1 from keyring_weather_class.teams where code=r.code and review->>'decision'='publish') then
        raise exception 'CHOOSE_TEAM';
      end if;
      ticket := jsonb_build_object('team',0,'sensor',p_data->'reference');
    else
      select * into chosen from keyring_weather_class.teams where code=r.code and num=target and review->>'decision'='publish';
      if not found then raise exception 'UNAVAILABLE'; end if;
      ticket := jsonb_build_object('team',chosen.num,'sensor',chosen.sensor);
    end if;
    update keyring_weather_class.teams set receipt=ticket||jsonb_build_object('observed','10:00','received',clock_timestamp())
      where code=r.code and num=t.num returning * into t;
    changed := true;
  else
    if p_action not in ('create','join','state') then raise exception 'INPUT'; end if;
  end case;
  if changed then
    update keyring_weather_class.rooms set stage=r.stage,opened=r.opened,closed=r.closed,revision=revision+1
      where code=r.code returning * into r;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('num',g.num,'station',g.sensor->>'id',
    'observation',case when g.sent_at is not null then g.sensor end,'sentAt',g.sent_at,
    'review',g.review,'received',g.receipt is not null,'requestedFrom',g.receipt->'team','requestedAt',g.receipt->>'received')
    order by g.num),'[]'::jsonb) into roster
    from keyring_weather_class.teams g where g.code=r.code;
  return jsonb_build_object('code',r.code,'stage',r.stage,'opened',r.opened,'revision',r.revision,'closed',r.closed,
    'role',case when is_teacher then 'teacher' else 'student' end, 'teams',roster,
    'me',case when t.num is not null then jsonb_build_object('num',t.num,'sensor',t.sensor,'sentAt',t.sent_at,'review',t.review,'receipt',t.receipt) end);
end;
$$;
revoke all on function public.keyring_weather_action(text,text,text,jsonb) from public, anon, authenticated;
grant execute on function public.keyring_weather_action(text,text,text,jsonb) to service_role;
notify pgrst, 'reload schema';
