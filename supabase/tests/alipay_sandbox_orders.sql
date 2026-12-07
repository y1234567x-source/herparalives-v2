begin;
insert into auth.users (id) values
  ('c1e79b79-2af5-4c36-bdde-ff923ac70a01'), ('c1e79b79-2af5-4c36-bdde-ff923ac70a02');
set local role authenticated;
do $$ begin
  begin
    perform public.settle_alipay_sandbox_order('x','20261202000000000001',125);
    raise exception 'Browser can directly grant credits';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
set local role service_role;
do $$
declare
  a uuid := 'c1e79b79-2af5-4c36-bdde-ff923ac70a01';
  b uuid := 'c1e79b79-2af5-4c36-bdde-ff923ac70a02';
  req uuid := 'c1e79b79-2af5-4c36-bdde-ff923ac70a03';
  order_a jsonb;
  order_b jsonb;
  payment text := '20261202000000000001';
begin
  order_a := public.create_alipay_sandbox_order(a,req,125);
  order_b := public.create_alipay_sandbox_order(b,req,125);
  if order_a->>'status' <> 'pending' or order_a->>'id' = order_b->>'id' then raise exception 'Invalid identities'; end if;
  if public.create_alipay_sandbox_order(a,req,999) <> order_a then raise exception 'Request replay changed original order'; end if;
  if public.settle_alipay_sandbox_order(order_a->>'merchant_number',payment,126) <> 'rejected' then raise exception 'Wrong price accepted'; end if;
  if public.settle_alipay_sandbox_order(order_a->>'merchant_number',payment,125) <> 'paid' then raise exception 'Valid payment failed'; end if;
  if public.settle_alipay_sandbox_order(order_a->>'merchant_number',payment,125) <> 'duplicate' then raise exception 'Notification reissued credit'; end if;
  begin
    perform public.settle_alipay_sandbox_order(order_b->>'merchant_number',payment,125);
    raise exception 'A reused provider payment was assigned to another order';
  exception when unique_violation then null;
  end;
  if (select remaining from public.personal_beta_credits where user_id=a) is distinct from 1 then raise exception 'Credit was not granted once'; end if;
  if exists(select from public.personal_beta_credits where user_id=b) or
     (select status from public.alipay_sandbox_orders where merchant_number=order_b->>'merchant_number') <> 'pending' then
    raise exception 'Invalid settlement was not rolled back';
  end if;
end $$;
rollback;
