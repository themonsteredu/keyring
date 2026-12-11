-- Additive. The earlier simulation and any sessions already in progress remain intact.
create table keyring_weather_class.kma_feed (
 id boolean primary key default true check(id), document jsonb not null, checked_at timestamptz not null default now()
);
create table keyring_weather_class.kma_rooms (
 code text primary key, owner_hash text not null unique, solo boolean not null,
 report jsonb not null, station text not null, stage smallint not null default 0, opened smallint not null default 0,
 revision bigint not null default 1, closed boolean not null default false, expires_at timestamptz not null default (now()+interval '24 hours')
);
create index keyring_kma_expiry on keyring_weather_class.kma_rooms(expires_at);
create table keyring_weather_class.kma_groups (
 code text not null references keyring_weather_class.kma_rooms on delete cascade, num int not null,
 actor_hash text not null, identified boolean not null default false, matched boolean not null default false,
 receipt jsonb, primary key(code,num), unique(code,actor_hash)
);
alter table keyring_weather_class.kma_feed enable row level security;
alter table keyring_weather_class.kma_rooms enable row level security;
alter table keyring_weather_class.kma_groups enable row level security;
revoke all on table keyring_weather_class.kma_feed,keyring_weather_class.kma_rooms,keyring_weather_class.kma_groups from public,anon,authenticated;
grant select,insert,update,delete on table keyring_weather_class.kma_feed,keyring_weather_class.kma_rooms,keyring_weather_class.kma_groups to service_role;

create function public.keyring_kma_lesson(p_action text,p_code text,p_actor text,p_data jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 r keyring_weather_class.kma_rooms; g keyring_weather_class.kma_groups; f keyring_weather_class.kma_feed;
 target int; i int; obs jsonb; roster jsonb; role_name text; changed boolean:=false;
begin
 if p_action in ('getFeed','saveFeed') then
   if p_action='saveFeed' then
     insert into keyring_weather_class.kma_feed as current(id,document) values(true,p_data) on conflict(id) do update
     set document=excluded.document,checked_at=now() where (excluded.document->>'observedAt') >= (current.document->>'observedAt');
   end if;
   select * into f from keyring_weather_class.kma_feed where id;
   return jsonb_build_object('report',f.document,'checkedAt',f.checked_at);
 end if;
 if p_actor is null or p_actor !~ '^[a-f0-9]{64}$' then raise exception 'AUTH'; end if;
 if p_action in ('create','solo') then
   if (p_data->'report'->>'provider') is distinct from 'KMA-ASOS' or not exists(
      select 1 from jsonb_array_elements(p_data->'report'->'rows') a where a->>'id'=p_data->>'station') then raise exception 'STATION'; end if;
   delete from keyring_weather_class.kma_rooms where expires_at<=now();
   loop
     select * into r from keyring_weather_class.kma_rooms where owner_hash=p_actor;
     exit when found;
     insert into keyring_weather_class.kma_rooms(code,owner_hash,solo,report,station,opened)
       values(upper(left(replace(gen_random_uuid()::text,'-',''),7)),p_actor,p_action='solo',p_data->'report',p_data->>'station',case when p_action='solo' then 3 else 0 end)
       on conflict do nothing returning * into r;
     exit when found;
   end loop;
 elsif p_action='state' then
   select * into r from keyring_weather_class.kma_rooms where code=p_code;
 else
   select * into r from keyring_weather_class.kma_rooms where code=p_code for update;
 end if;
 if r.code is null or r.expires_at<=now() then raise exception 'NO_ROOM'; end if;
 if r.solo and r.owner_hash<>p_actor then raise exception 'AUTH'; end if;
 role_name:=case when r.owner_hash=p_actor then case when r.solo then 'solo' else 'teacher' end else 'student' end;
 select * into g from keyring_weather_class.kma_groups where code=r.code and actor_hash=p_actor;
 if r.closed and p_action not in ('state','close') then raise exception 'CLOSED'; end if;
 if p_action in ('join','solo') and g.num is null and role_name<>'teacher' then
   select coalesce(max(num),0)+1 into i from keyring_weather_class.kma_groups where code=r.code;
   if i>120 then raise exception 'FULL_ROOM'; end if;
   insert into keyring_weather_class.kma_groups(code,num,actor_hash) values(r.code,i,p_actor) returning * into g; changed:=true;
 end if;
 if role_name<>'teacher' and g.num is null then raise exception 'AUTH'; end if;
 if p_action in ('stage','close') and role_name<>'teacher' then raise exception 'AUTH'; end if;
 if p_action in ('identify','read','receive') and g.num is null then raise exception 'AUTH'; end if;
 select a into obs from jsonb_array_elements(r.report->'rows') a where a->>'id'=r.station;
 case p_action
 when 'stage' then
   target:=(p_data->>'stage')::int;
   if target is null or target not between 0 and 3 or target>r.opened+1 or (p_data->>'from')::int is distinct from r.stage then raise exception 'STAGE'; end if;
   r.stage:=target; r.opened:=greatest(r.opened,target); changed:=true;
 when 'close' then r.closed:=true; changed:=true;
 when 'identify' then
   if p_data->>'source' is distinct from 'station' then raise exception 'SOURCE'; end if;
   if not g.identified then update keyring_weather_class.kma_groups set identified=true where code=r.code and num=g.num returning * into g; changed:=true; end if;
 when 'read' then
   if not g.identified or r.opened<1 then raise exception 'ORDER'; end if;
   if (p_data->>'station') is distinct from r.station or (p_data->>'meaning') is distinct from 'observed' then raise exception 'READING'; end if;
   if not g.matched then update keyring_weather_class.kma_groups set matched=true where code=r.code and num=g.num returning * into g; changed:=true; end if;
 when 'receive' then
   if not g.matched or r.opened<2 then raise exception 'ORDER'; end if;
   if g.receipt is null then update keyring_weather_class.kma_groups set receipt=jsonb_build_object('provider','KMA-ASOS','record',obs,'receivedAt',clock_timestamp())
     where code=r.code and num=g.num returning * into g; changed:=true; end if;
 else
   if p_action not in ('create','solo','join','state') then raise exception 'INPUT'; end if;
 end case;
 if changed then update keyring_weather_class.kma_rooms set stage=r.stage,opened=r.opened,closed=r.closed,revision=revision+1 where code=r.code returning * into r; end if;
 if role_name='teacher' then
  select coalesce(jsonb_agg(jsonb_build_object('num',a.num,'identified',a.identified,'matched',a.matched,'received',a.receipt is not null) order by a.num),'[]'::jsonb)
   into roster from keyring_weather_class.kma_groups a where a.code=r.code;
 end if;
 return jsonb_build_object('code',r.code,'role',role_name,'stage',r.stage,'opened',r.opened,'closed',r.closed,'revision',r.revision,
 'report',r.report,'station',r.station,'groups',coalesce(roster,'[]'::jsonb),'me',case when g.num is not null then
 jsonb_build_object('num',g.num,'identified',g.identified,'matched',g.matched,'receipt',g.receipt) end);
end; $$;
revoke all on function public.keyring_kma_lesson(text,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.keyring_kma_lesson(text,text,text,jsonb) to service_role;
notify pgrst,'reload schema';
