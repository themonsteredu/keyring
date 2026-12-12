-- Additive extension of the KMA lesson. A room and all its entries expire together.
create table keyring_weather_class.on_air (
 code text primary key references keyring_weather_class.kma_rooms(code) on delete cascade,
 round_no smallint not null default 1 check(round_no between 1 and 5),
 hint boolean not null default false, revealed boolean not null default false,
 spot int not null default 0
);
create table keyring_weather_class.on_air_answers (
 code text references keyring_weather_class.on_air(code) on delete cascade,
 round_no smallint check(round_no between 1 and 5), num int,
 body jsonb not null check(jsonb_typeof(body)='object' and octet_length(body::text)<500),
 sent_at timestamptz not null default clock_timestamp(),
 score smallint not null default 0 check(score between 0 and 2), guess boolean,
 primary key(code,round_no,num),
 foreign key(code,num) references keyring_weather_class.kma_groups(code,num) on delete cascade
);
alter table keyring_weather_class.on_air enable row level security;
alter table keyring_weather_class.on_air_answers enable row level security;
revoke all on keyring_weather_class.on_air,keyring_weather_class.on_air_answers from public,anon,authenticated;
grant select,insert,update,delete on keyring_weather_class.on_air,keyring_weather_class.on_air_answers to service_role;

create function public.keyring_kma_onair(p_action text,p_code text,p_actor text,p_data jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 s jsonb; a keyring_weather_class.on_air; me int; teacher boolean; solo boolean;
 cmd text:=p_data->>'cmd'; who int; rev bigint; board jsonb; queue jsonb; prior jsonb;
begin
 -- Serialize submissions, grading and locking the round. State reads share the same snapshot.
 if p_action in ('live','receive') then
   perform 1 from keyring_weather_class.kma_rooms where code=p_code for update;
   s:=public.keyring_kma_lesson('state',p_code,p_actor,'{}');
   if (s->>'closed')::boolean then raise exception 'CLOSED'; end if;
   if p_action='receive' then
     if s->'report'->>'onAir'='true' and (s->>'opened')::int>=2 and s->'me'->>'matched'='false' then
       perform public.keyring_kma_lesson('identify',p_code,p_actor,'{"source":"station"}');
       perform public.keyring_kma_lesson('read',p_code,p_actor,jsonb_build_object('station',s->>'station','meaning','observed'));
     end if;
     s:=public.keyring_kma_lesson('receive',p_code,p_actor,p_data);
   end if;
 else
   if p_action='state' then perform 1 from keyring_weather_class.kma_rooms where code=p_code for share; end if;
   s:=public.keyring_kma_lesson(p_action,p_code,p_actor,p_data);
 end if;
 if s->'report'->>'onAir' is distinct from 'true' then
   if p_action='live' then raise exception 'ORDER'; end if;
   return s;
 end if;
 p_code:=s->>'code'; me:=(s->'me'->>'num')::int;
 teacher:=s->>'role'='teacher'; solo:=s->>'role'='solo';
 if p_action in ('create','solo') then
   insert into keyring_weather_class.on_air(code) values(p_code) on conflict do nothing;
 end if;
 select * into strict a from keyring_weather_class.on_air where code=p_code;
 if p_action='live' then
   if not solo and s->>'stage'<>'1' or (p_data->>'round')::int is distinct from a.round_no then raise exception 'STAGE'; end if;
   if cmd='submit' then
     if me is null then raise exception 'AUTH'; end if;
     if a.revealed then raise exception 'LOCKED'; end if;
     insert into keyring_weather_class.on_air_answers as ans(code,round_no,num,body)
       values(p_code,a.round_no,me,p_data->'body') on conflict do nothing;
     if not found then raise exception 'LOCKED'; end if;
     if solo then a.spot:=me; a.revealed:=a.round_no<5; end if;
   elsif not teacher and not solo then raise exception 'AUTH';
   elsif cmd='hint' then a.hint:=true;
   elsif cmd='reveal' then a.revealed:=true;
   elsif cmd='next' then
     if not a.revealed or a.round_no=5 then raise exception 'ORDER'; end if;
     a.round_no:=a.round_no+1; a.hint:=false; a.revealed:=false; a.spot:=0;
   elsif cmd in ('spot','award','guess') then
     who:=(p_data->>'num')::int;
     if not exists(select 1 from keyring_weather_class.on_air_answers t where t.code=p_code and t.round_no=a.round_no and t.num=who) then raise exception 'INPUT'; end if;
     if cmd='spot' then a.spot:=who;
     elsif who<>a.spot then raise exception 'STAGE';
     elsif cmd='award' and teacher then
       update keyring_weather_class.on_air_answers set score=(p_data->>'score')::int
         where code=p_code and round_no=a.round_no and num=who;
     elsif cmd='guess' and a.round_no=5 and not a.revealed then
       update keyring_weather_class.on_air_answers set guess=(p_data->>'guess')::boolean
         where code=p_code and round_no=5 and num=who and guess is null;
       if not found then raise exception 'LOCKED'; end if;
       if solo then a.revealed:=true; end if;
     else raise exception 'ORDER'; end if;
   else raise exception 'INPUT'; end if;
   update keyring_weather_class.on_air set round_no=a.round_no,hint=a.hint,revealed=a.revealed,spot=a.spot where code=p_code;
   update keyring_weather_class.kma_rooms set revision=revision+1 where code=p_code returning revision into rev;
   s:=s||jsonb_build_object('revision',rev);
 end if;
 select coalesce(jsonb_agg(jsonb_build_object('num',r.num,'score',r.total) order by r.total desc,r.num),'[]')
   into board from (select g.num,coalesce(sum(t.score),0) total from keyring_weather_class.kma_groups g
     left join keyring_weather_class.on_air_answers t on t.code=g.code and t.num=g.num
     where g.code=p_code group by g.num) r;
 -- Do not expose competing forecasts until they are locked. Only put a called team's work on air.
 select coalesce(jsonb_agg(jsonb_build_object('num',t.num,'score',t.score,'guess',t.guess,
    'body',case when t.num=me or (t.num=a.spot and (a.round_no<>3 or a.revealed)) or a.revealed then t.body end,
    'forecast',case when a.round_no=4 and (t.num=me or t.num=a.spot or a.revealed) then f.body->'temp' end)
    order by t.sent_at,t.num),'[]') into queue
   from keyring_weather_class.on_air_answers t left join keyring_weather_class.on_air_answers f
     on f.code=t.code and f.num=t.num and f.round_no=3
   where t.code=p_code and t.round_no=a.round_no;
 if a.round_no=4 then
   select body into prior from keyring_weather_class.on_air_answers where code=p_code and round_no=3 and num=me;
 end if;
 return s||jsonb_build_object('live',jsonb_build_object('round',a.round_no,'hint',a.hint,'revealed',a.revealed,
   'spot',a.spot,'board',board,'queue',queue,'forecast',prior));
end; $$;
revoke all on function public.keyring_kma_onair(text,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.keyring_kma_onair(text,text,text,jsonb) to service_role;
notify pgrst,'reload schema';
