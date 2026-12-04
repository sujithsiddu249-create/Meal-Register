-- Allow trusted Supabase Edge Functions using the service_role key to
-- verify and manage register memberships. Browser roles receive no new access.
grant usage on schema public to service_role;
grant select, insert, update, delete
  on table public.meal_register_users
  to service_role;
