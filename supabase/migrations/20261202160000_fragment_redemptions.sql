-- Every successful exchange spends one of each dimension and grants one creation.
create table public.fragment_redemptions (
  user_id uuid not null references auth.users (id) on delete cascade,
  request_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (user_id, request_id)
);
alter table public.fragment_redemptions enable row level security;
revoke all on public.fragment_redemptions from public, anon, authenticated;
grant select, insert on public.fragment_redemptions to service_role;

create function public.fragment_entitlements(account_id uuid, earned jsonb, request_id uuid)
returns jsonb language plpgsql security invoker set search_path = ''
as $$
declare
  dimensions constant text[] := array['stability','freedom','achievement','relationship','self'];
  dim text;
  spent integer;
  times_left integer;
  available jsonb := '{}'::jsonb;
  outcome text := 'balance';
begin
  if account_id is null or jsonb_typeof(earned) is distinct from 'object' then
    raise exception using errcode='22023', message='Invalid fragment source';
  end if;
  foreach dim in array dimensions loop
    if jsonb_typeof(earned->dim) is distinct from 'number' or (earned->>dim) !~ '^[0-9]{1,5}$' then
      raise exception using errcode='22023', message='Invalid fragment total';
    end if;
  end loop;
  -- Serialize duplicate redemption requests and credit changes made by the generator.
  perform pg_advisory_xact_lock(hashtextextended('personal-generation:' || account_id::text, 0));
  select count(*)::integer into spent from public.fragment_redemptions r where r.user_id = account_id;

  if request_id is not null then
    if exists(select from public.fragment_redemptions r where r.user_id = account_id and r.request_id = fragment_entitlements.request_id) then
      outcome := 'duplicate';
    elsif exists(select from unnest(dimensions) as d(name) where (earned->>d.name)::integer <= spent) then
      outcome := 'insufficient';
    else
      insert into public.fragment_redemptions(user_id,request_id) values(account_id,request_id);
      insert into public.personal_beta_credits(user_id, remaining) values(account_id,1)
        on conflict (user_id) do update set remaining = personal_beta_credits.remaining + 1;
      spent := spent + 1;
      outcome := 'redeemed';
    end if;
  end if;

  foreach dim in array dimensions loop
    available := available || jsonb_build_object(dim,greatest(0,(earned->>dim)::integer-spent));
  end loop;
  select c.remaining into times_left from public.personal_beta_credits c where c.user_id = account_id;
  return jsonb_build_object('status',outcome,'available',available,'remaining',coalesce(times_left,0));
end;
$$;
revoke all on function public.fragment_entitlements(uuid,jsonb,uuid) from public, anon, authenticated;
grant execute on function public.fragment_entitlements(uuid,jsonb,uuid) to service_role;
