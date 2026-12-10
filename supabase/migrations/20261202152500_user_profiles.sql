-- Account identities stay in Supabase Auth; optional profile data is separate.
create table public.user_profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  nickname text,
  constraint user_profiles_valid_nickname check (
    nickname is null or (
      nickname = btrim(nickname)
      and char_length(nickname) between 1 and 24
      and nickname !~ '[[:cntrl:]]'
    )
  )
);

alter table public.user_profiles enable row level security;
revoke all on public.user_profiles from public, anon, authenticated;
grant select, insert, update on public.user_profiles to authenticated;

create policy user_profiles_select_self on public.user_profiles
  for select to authenticated using ((select auth.uid()) = user_id);
create policy user_profiles_insert_self on public.user_profiles
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy user_profiles_update_self on public.user_profiles
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
