-- Run after kma-lesson.sql. Existing classes keep their original activity and records.
alter table keyring_weather_class.kma_rooms add column inquiry boolean not null default false;
alter table keyring_weather_class.kma_groups
  add column plan jsonb, add column finding jsonb, add column proof jsonb, add column notes jsonb not null default '[]';
create or replace function public.keyring_kma_lesson(p_action text,p_code text,p_actor text,p_data jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 r keyring_weather_class.kma_rooms; g keyring_weather_class.kma_groups; f keyring_weather_class.kma_feed;
 target int; i int; obs jsonb; peer_row jsonb; focus text; other numeric; base numeric; expected text; note_id text; note_index int;
 candidate keyring_weather_class.kma_groups; roster jsonb; role_name text; changed boolean:=false;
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
   if p_data->'inquiry'='true'::jsonb and jsonb_array_length(p_data->'report'->'rows')<2 then raise exception 'PAIR'; end if;
   delete from keyring_weather_class.kma_rooms where expires_at<=now();
   loop
     select * into r from keyring_weather_class.kma_rooms where owner_hash=p_actor;
     exit when found;
     insert into keyring_weather_class.kma_rooms(code,owner_hash,solo,report,station,opened,inquiry)
       values(upper(left(replace(gen_random_uuid()::text,'-',''),7)),p_actor,p_action='solo',p_data->'report',p_data->>'station',case when p_action='solo' then 3 else 0 end,coalesce(p_data->'inquiry'='true'::jsonb,false))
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
 if p_action in ('stage','close','ask') and role_name<>'teacher' then raise exception 'AUTH'; end if;
 if p_action in ('identify','read','receive','plan','compare','audit','answer') and g.num is null then raise exception 'AUTH'; end if;
 select a into obs from jsonb_array_elements(r.report->'rows') a where a->>'id'=r.station;
 if r.inquiry and p_action in ('identify','read') then raise exception 'ORDER'; end if;
 if not r.inquiry and p_action in ('plan','compare','audit','ask','answer') then raise exception 'ORDER'; end if;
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
 when 'plan' then
   if g.finding is not null and g.plan is distinct from p_data then raise exception 'PLAN_FIXED'; end if;
   if coalesce(p_data->>'metric','') not in ('temp','rh') or coalesce(p_data->>'prediction','') not in ('target','peer','equal','unsure') or
      length(btrim(coalesce(p_data->>'reason',''))) not between 1 and 200 then raise exception 'INPUT'; end if;
   if r.station=p_data->>'peer' or not exists(select 1 from jsonb_array_elements(r.report->'rows') a where a->>'id'=p_data->>'peer') then raise exception 'PAIR'; end if;
   if g.plan is distinct from p_data then
     update keyring_weather_class.kma_groups set plan=p_data,identified=true where code=r.code and num=g.num returning * into g; changed:=true;
   end if;
 when 'compare' then
   if g.plan is null or r.opened<1 then raise exception 'ORDER'; end if;
   if g.plan->>'peer' is distinct from p_data->>'peer' or g.plan->>'metric' is distinct from p_data->>'metric' then raise exception 'PLAN_CHANGED'; end if;
   select a into peer_row from jsonb_array_elements(r.report->'rows') a where a->>'id'=g.plan->>'peer';
   focus:=g.plan->>'metric'; base:=(obs->>focus)::numeric; other:=(peer_row->>focus)::numeric;
   expected:=case when base>other then 'target' when base<other then 'peer' else 'equal' end;
   if jsonb_typeof(p_data->'gap') is distinct from 'number' or p_data->>'direction' is distinct from expected then raise exception 'COMPARE'; end if;
   if (p_data->>'gap')::numeric is distinct from abs(base-other) then raise exception 'GAP'; end if;
   if length(btrim(coalesce(p_data->>'conclusion',''))) not between 1 and 240 then raise exception 'INPUT'; end if;
   if g.finding is distinct from p_data then update keyring_weather_class.kma_groups set finding=p_data,matched=true where code=r.code and num=g.num returning * into g; changed:=true; end if;
 when 'audit' then
   if g.finding is null or r.opened<2 then raise exception 'ORDER'; end if;
   focus:=case when mod(g.num+r.station::int,2)=1 then 'rh' else 'temp' end;
   if p_data->>'field' is distinct from focus or p_data->>'from' is distinct from g.plan->>'peer' then raise exception 'TRACE'; end if;
   if jsonb_typeof(p_data->'value') is distinct from 'number' or (p_data->>'value')::numeric is distinct from (obs->>focus)::numeric then raise exception 'REPAIR'; end if;
   if length(btrim(coalesce(p_data->>'reason',''))) not between 1 and 240 then raise exception 'INPUT'; end if;
   if g.proof is distinct from p_data then update keyring_weather_class.kma_groups set proof=p_data where code=r.code and num=g.num returning * into g; changed:=true; end if;
 when 'ask' then
   if length(btrim(coalesce(p_data->>'question',''))) not between 1 and 200 then raise exception 'INPUT'; end if;
   select * into candidate from keyring_weather_class.kma_groups where code=r.code and num=(p_data->>'num')::int;
   if candidate.num is null then raise exception 'INPUT'; end if;
   if (candidate.notes-> -1 ->>'question') is distinct from (p_data->>'question') or (candidate.notes-> -1 ? 'answer') then
     update keyring_weather_class.kma_groups set notes=notes||jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'question',p_data->>'question','askedAt',clock_timestamp())) where code=r.code and num=candidate.num; changed:=true;
   end if;
 when 'answer' then
   if length(btrim(coalesce(p_data->>'answer',''))) not between 1 and 240 then raise exception 'INPUT'; end if;
   note_id:=p_data->>'id';
   select (pos-1)::int into note_index from jsonb_array_elements(g.notes) with ordinality as m(v,pos) where v->>'id'=note_id;
   if note_index is null then raise exception 'INPUT'; end if;
   if g.notes->note_index->>'answer' is distinct from p_data->>'answer' then
     update keyring_weather_class.kma_groups set notes=jsonb_set(notes,array[note_index::text],(notes->note_index)||jsonb_build_object('answer',p_data->>'answer','answeredAt',clock_timestamp())) where code=r.code and num=g.num returning * into g; changed:=true;
   end if;
 when 'receive' then
   if r.inquiry and g.proof is null then raise exception 'PROOF'; end if;
   if not g.matched or r.opened<2 then raise exception 'ORDER'; end if;
   if g.receipt is null then update keyring_weather_class.kma_groups set receipt=jsonb_build_object('provider','KMA-ASOS','record',obs,'receivedAt',clock_timestamp())
     where code=r.code and num=g.num returning * into g; changed:=true; end if;
 else
   if p_action not in ('create','solo','join','state') then raise exception 'INPUT'; end if;
 end case;
 if changed then update keyring_weather_class.kma_rooms set stage=r.stage,opened=r.opened,closed=r.closed,revision=revision+1 where code=r.code returning * into r; end if;
 if role_name='teacher' then
  select coalesce(jsonb_agg(jsonb_build_object('num',a.num,'identified',a.identified,'matched',a.matched,'received',a.receipt is not null,'plan',a.plan,'finding',a.finding,'proof',a.proof,'notes',a.notes) order by a.num),'[]'::jsonb)
   into roster from keyring_weather_class.kma_groups a where a.code=r.code;
 end if;
 return jsonb_build_object('code',r.code,'role',role_name,'inquiry',r.inquiry,'stage',r.stage,'opened',r.opened,'closed',r.closed,'revision',r.revision,
 'report',r.report,'station',r.station,'groups',coalesce(roster,'[]'::jsonb),'me',case when g.num is not null then
 jsonb_build_object('num',g.num,'identified',g.identified,'matched',g.matched,'receipt',g.receipt,'plan',g.plan,'finding',g.finding,'proof',g.proof,'notes',g.notes) end);
end; $$;
revoke all on function public.keyring_kma_lesson(text,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.keyring_kma_lesson(text,text,text,jsonb) to service_role;
notify pgrst,'reload schema';
