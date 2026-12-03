create table public.alipay_sandbox_orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  request_id uuid not null,
  merchant_number text generated always as ('HPL' || replace(id::text,'-','')) stored unique,
  provider_trade_number text unique,
  amount_fen integer not null check (amount_fen between 1 and 100000),
  status text not null default 'pending' check (status in ('pending','paid')),
  created_at timestamptz not null default now(),
  paid_at timestamptz,
  unique (user_id,request_id),
  check ((status = 'paid') = (provider_trade_number is not null and paid_at is not null))
);
alter table public.alipay_sandbox_orders enable row level security;
revoke all on public.alipay_sandbox_orders from public, anon, authenticated;
grant select, insert, update on public.alipay_sandbox_orders to service_role;

create function public.create_alipay_sandbox_order(account_id uuid, client_request_id uuid, cents integer)
returns jsonb language plpgsql security invoker set search_path = ''
as $$
declare o public.alipay_sandbox_orders;
begin
  insert into public.alipay_sandbox_orders(user_id,request_id,amount_fen)
    values(account_id,client_request_id,cents) on conflict (user_id,request_id) do nothing;
  select * into strict o from public.alipay_sandbox_orders
    where user_id = account_id and request_id = client_request_id;
  return jsonb_build_object('id',o.id,'merchant_number',o.merchant_number,'amount_fen',o.amount_fen,'status',o.status);
end;
$$;

create function public.settle_alipay_sandbox_order(merchant_no text, provider_no text, cents integer)
returns text language plpgsql security invoker set search_path = ''
as $$
declare o public.alipay_sandbox_orders;
begin
  if provider_no is null or provider_no !~ '^[0-9]{10,64}$' then return 'rejected'; end if;
  select * into o from public.alipay_sandbox_orders where merchant_number = merchant_no for update;
  if not found or o.amount_fen is distinct from cents then return 'rejected'; end if;
  if o.status = 'paid' then
    return case when o.provider_trade_number = provider_no then 'duplicate' else 'rejected' end;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('personal-generation:' || o.user_id::text, 0));
  update public.alipay_sandbox_orders
    set status='paid', provider_trade_number=provider_no, paid_at=now() where id=o.id;
  insert into public.personal_beta_credits(user_id,remaining) values(o.user_id,1)
    on conflict (user_id) do update set remaining = personal_beta_credits.remaining + 1;
  return 'paid';
end;
$$;
revoke all on function public.create_alipay_sandbox_order(uuid,uuid,integer),
  public.settle_alipay_sandbox_order(text,text,integer) from public, anon, authenticated;
grant execute on function public.create_alipay_sandbox_order(uuid,uuid,integer),
  public.settle_alipay_sandbox_order(text,text,integer) to service_role;
