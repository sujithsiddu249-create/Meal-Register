-- Add staff access to the existing single shared meal register.
-- The original owner UUID is retained as the workspace owner_id so existing
-- rows and composite foreign keys remain intact.

create table if not exists public.meal_register_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('admin', 'staff')),
  invited_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.meal_register_users enable row level security;
revoke all on public.meal_register_users from anon;
grant select on public.meal_register_users to authenticated;

-- Bootstrap the existing owner as the register administrator.
insert into public.meal_register_users (user_id, role)
values ('e74c1f48-4b93-4866-b3c1-813eb71c5bcf'::uuid, 'admin')
on conflict (user_id) do update set role = 'admin';

create or replace function public.is_meal_register_member()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.meal_register_users u
    where u.user_id = (select auth.uid())
  );
$$;

create or replace function public.is_meal_register_admin()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.meal_register_users u
    where u.user_id = (select auth.uid()) and u.role = 'admin'
  );
$$;

revoke all on function public.is_meal_register_member() from public, anon;
revoke all on function public.is_meal_register_admin() from public, anon;
grant execute on function public.is_meal_register_member() to authenticated;
grant execute on function public.is_meal_register_admin() to authenticated;

drop policy if exists "single owner manages meal options" on public.meal_options;
drop policy if exists "members read meal options" on public.meal_options;
drop policy if exists "admins manage meal options" on public.meal_options;
create policy "members read meal options"
  on public.meal_options for select to authenticated
  using (
    owner_id = 'e74c1f48-4b93-4866-b3c1-813eb71c5bcf'::uuid
    and (select public.is_meal_register_member())
  );
create policy "admins manage meal options"
  on public.meal_options for all to authenticated
  using (
    owner_id = 'e74c1f48-4b93-4866-b3c1-813eb71c5bcf'::uuid
    and (select public.is_meal_register_admin())
  )
  with check (
    owner_id = 'e74c1f48-4b93-4866-b3c1-813eb71c5bcf'::uuid
    and (select public.is_meal_register_admin())
  );

drop policy if exists "single owner manages meal entries" on public.meal_entries;
drop policy if exists "members manage meal entries" on public.meal_entries;
create policy "members manage meal entries"
  on public.meal_entries for all to authenticated
  using (
    owner_id = 'e74c1f48-4b93-4866-b3c1-813eb71c5bcf'::uuid
    and (select public.is_meal_register_member())
  )
  with check (
    owner_id = 'e74c1f48-4b93-4866-b3c1-813eb71c5bcf'::uuid
    and (select public.is_meal_register_member())
  );

drop policy if exists "users read own register membership" on public.meal_register_users;
create policy "users read own register membership"
  on public.meal_register_users for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_meal_register_admin()));

-- Only the trusted Edge Function (service role) may create or change memberships.
revoke insert, update, delete on public.meal_register_users from authenticated;

