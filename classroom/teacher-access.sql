-- Set the bcrypt verifier separately in the private schema. No default PIN in source.
create table if not exists keyring_weather_class.instructor_key (
  id boolean primary key default true check(id), verifier text not null
);
create table if not exists keyring_weather_class.instructor_attempts (
  bucket text primary key, since timestamptz not null default now(), failures int not null default 0
);
alter table keyring_weather_class.instructor_key enable row level security;
alter table keyring_weather_class.instructor_attempts enable row level security;
revoke all on table keyring_weather_class.instructor_key, keyring_weather_class.instructor_attempts from public,anon,authenticated;
grant select on keyring_weather_class.instructor_key to service_role;
grant select,insert,update,delete on keyring_weather_class.instructor_attempts to service_role;

create or replace function public.keyring_check_instructor(p_pin text,p_bucket text)
returns text language plpgsql security invoker set search_path='' as $$
declare
  counter keyring_weather_class.instructor_attempts;
  hash_value text;
begin
  if p_bucket is null or p_bucket !~ '^[a-f0-9]{64}$' or p_pin is null or p_pin !~ '^[0-9]{4}$' then return 'PIN'; end if;
  delete from keyring_weather_class.instructor_attempts where since < now() - interval '5 minutes';
  insert into keyring_weather_class.instructor_attempts (bucket) values(p_bucket) on conflict do nothing;
  select * into counter from keyring_weather_class.instructor_attempts where bucket=p_bucket for update;
  if counter.failures>=8 then return 'SLOW'; end if;
  select verifier into hash_value from keyring_weather_class.instructor_key where id;
  if hash_value is not null and extensions.crypt(p_pin,hash_value)=hash_value then
    delete from keyring_weather_class.instructor_attempts where bucket=p_bucket;
    return 'OK';
  end if;
  update keyring_weather_class.instructor_attempts set failures=failures+1 where bucket=p_bucket;
  return 'PIN';
end;
$$;
revoke execute on function public.keyring_check_instructor(text,text) from public,anon,authenticated;
grant execute on function public.keyring_check_instructor(text,text) to service_role;

-- The two tables are private. Only the server role can read the verifier or update attempts.
do $$
begin
  if not exists(select 1 from pg_policies where schemaname='keyring_weather_class' and tablename='instructor_key' and policyname='instructor_verifier_service') then
    create policy instructor_verifier_service on keyring_weather_class.instructor_key for select to service_role using (true);
  end if;
  if not exists(select 1 from pg_policies where schemaname='keyring_weather_class' and tablename='instructor_attempts' and policyname='instructor_attempts_service') then
    create policy instructor_attempts_service on keyring_weather_class.instructor_attempts for all to service_role using (true) with check (true);
  end if;
end;
$$;
