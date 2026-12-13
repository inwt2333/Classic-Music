begin;

-- Return the signed-in user's profile and role in one request. The two
-- underlying tables retain their independent write permissions and RLS.
create or replace function public.current_account()
returns table (display_name text, role text)
language sql stable security invoker
set search_path = ''
as $$
  select p.display_name, coalesce(r.role, 'user')
  from public.profiles as p
  left join public.user_roles as r on r.user_id = p.id
  where p.id = (select auth.uid());
$$;

revoke all on function public.current_account() from public, anon;
grant execute on function public.current_account() to authenticated;

commit;
