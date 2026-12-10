begin;

insert into auth.users (id) values
  ('8e38e27c-0db9-4b56-8dd7-dc7e26094d01'),
  ('8e38e27c-0db9-4b56-8dd7-dc7e26094d02');

set local role authenticated;
select set_config('request.jwt.claim.sub', '8e38e27c-0db9-4b56-8dd7-dc7e26094d01', true);
insert into public.user_profiles values (auth.uid(), '栖光');
insert into public.user_profiles values (auth.uid(), '星光')
  on conflict (user_id) do update set nickname = excluded.nickname;
do $$
begin
  if (select nickname from public.user_profiles where user_id=auth.uid()) is distinct from '星光' then
    raise exception 'Owner cannot upsert profile';
  end if;
  begin
    insert into public.user_profiles values ('8e38e27c-0db9-4b56-8dd7-dc7e26094d02', 'Not my row');
    raise exception 'Cross-account insert accepted';
  exception when insufficient_privilege then null;
  end;
end $$;

select set_config('request.jwt.claim.sub', '8e38e27c-0db9-4b56-8dd7-dc7e26094d02', true);
do $$
declare affected integer;
begin
  if exists(select 1 from public.user_profiles) then raise exception 'Cross-account read accepted'; end if;
  update public.user_profiles set nickname='Not my row';
  get diagnostics affected = row_count;
  if affected <> 0 then raise exception 'Cross-account update accepted'; end if;
end $$;

reset role;
set local role anon;
do $$
begin
  begin
    perform nickname from public.user_profiles;
    raise exception 'Guest read accepted';
  exception when insufficient_privilege then null;
  end;
end $$;

reset role;
delete from auth.users where id='8e38e27c-0db9-4b56-8dd7-dc7e26094d01';
do $$
begin
  if exists(select 1 from public.user_profiles where user_id='8e38e27c-0db9-4b56-8dd7-dc7e26094d01') then
    raise exception 'Deleted account left its profile behind';
  end if;
end $$;

rollback;
