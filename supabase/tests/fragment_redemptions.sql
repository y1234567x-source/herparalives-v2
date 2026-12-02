begin;

insert into auth.users (id) values
  ('1aacd25f-39bd-47ab-86a5-d09db8700c01'), ('1aacd25f-39bd-47ab-86a5-d09db8700c02');
set local role authenticated;
do $$ begin
  begin
    perform public.fragment_entitlements('1aacd25f-39bd-47ab-86a5-d09db8700c01', '{}', null);
    raise exception 'Authenticated callers must not access the privileged RPC';
  exception when insufficient_privilege then null;
  end;
end $$;

reset role;
set local role service_role;
do $$
declare
  a uuid := '1aacd25f-39bd-47ab-86a5-d09db8700c01';
  b uuid := '1aacd25f-39bd-47ab-86a5-d09db8700c02';
  token uuid := '1aacd25f-39bd-47ab-86a5-d09db8700c03';
  next_token uuid := '1aacd25f-39bd-47ab-86a5-d09db8700c04';
  enough jsonb := '{"stability":1,"freedom":2,"achievement":1,"relationship":1,"self":1}';
  low jsonb := enough || '{"self":0}';
  out jsonb;
begin
  out := public.fragment_entitlements(a, low, token);
  if out->>'status' <> 'insufficient' or (out->>'remaining')::int <> 0 then
    raise exception 'Insufficient fragments awarded credit';
  end if;
  out := public.fragment_entitlements(a, enough, token);
  if out->>'status' <> 'redeemed' or (out->>'remaining')::int <> 1 or out->'available' <> '{"stability":0,"freedom":1,"achievement":0,"relationship":0,"self":0}' then
    raise exception 'Exchange failed: %', out;
  end if;
  out := public.fragment_entitlements(a, low, token);
  if out->>'status' <> 'duplicate' or (out->>'remaining')::int <> 1 then raise exception 'Retry repeated grant'; end if;
  if public.fragment_entitlements(a, enough, next_token)->>'status' <> 'insufficient' then raise exception 'Double spend accepted'; end if;
  if public.fragment_entitlements(b, enough, null)->>'remaining' <> '0' then raise exception 'Cross-account leak'; end if;
  update public.personal_beta_credits set remaining = remaining - 1 where user_id = a;
  if public.fragment_entitlements(a, enough, token)->>'remaining' <> '0' then raise exception 'Retry restored already used credit'; end if;
  begin
    perform public.fragment_entitlements(a, '{"stability":1}', next_token);
    raise exception 'Bad fragment payload accepted';
  exception when invalid_parameter_value then null;
  end;
end $$;
rollback;
