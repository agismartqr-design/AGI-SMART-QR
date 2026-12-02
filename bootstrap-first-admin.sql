-- One-time first administrator bootstrap. Run as project owner.
-- 1. Create and confirm the Auth user in Supabase Dashboard > Authentication > Users.
-- 2. Replace the two placeholders below with that user's exact email and display name.
-- 3. Run this SQL once in Supabase SQL Editor.
-- 4. It refuses to run if an Admin profile already exists.
-- Never store the user's password in this file.

do $bootstrap$
declare
  v_auth_user auth.users%rowtype;
  v_email text := lower(trim('REPLACE WITH ADMIN EMAIL'));
  v_display_name text := trim('REPLACE WITH ADMIN DISPLAY NAME');
begin
  if v_email = '' or v_email = 'replace with admin email' or v_display_name = '' or v_display_name = 'REPLACE WITH ADMIN DISPLAY NAME' then
    raise exception 'Replace the Admin email and display name placeholders before running this script';
  end if;

  if exists (select 1 from public.profiles where role = 'admin') then
    raise exception 'An Admin profile already exists. Use the existing Admin account; do not bootstrap another one.';
  end if;

  select * into v_auth_user
  from auth.users
  where lower(email) = v_email and email_confirmed_at is not null;

  if not found then
    raise exception 'No confirmed Supabase Auth user exists for email %', v_email;
  end if;

  insert into public.profiles (id, role, display_name, contact_email, account_status)
  values (v_auth_user.id, 'admin'::public.naks_role, v_display_name, v_email, 'active'::public.naks_account_status);
end
$bootstrap$;

-- Verify the initial Admin profile was created.
select id, role, display_name, contact_email, account_status
from public.profiles
where role = 'admin'
order by created_at;
