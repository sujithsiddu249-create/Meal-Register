-- Add durable staff profiles, module/action permissions, and account status.
-- Admins always retain full access. Existing meal entries and menu options stay intact.

alter table public.meal_register_users
  add column if not exists email text,
  add column if not exists display_name text,
  add column if not exists active boolean not null default true,
  add column if not exists permissions jsonb not null default '{
    "modules": {"dashboard": true, "entries": true, "reports": true, "dropdowns": false, "team": false},
    "actions": {"view": true, "create": true, "edit": true, "delete": false, "export": false, "manage": false}
  }'::jsonb;

update public.meal_register_users m
set email = coalesce(m.email, u.email),
    display_name = coalesce(
      nullif(m.display_name, ''),
      nullif(u.raw_user_meta_data ->> 'full_name', ''),
      split_part(coalesce(u.email, ''), '@', 1)
    )
from auth.users u
where u.id = m.user_id;

alter table public.meal_register_users
  drop constraint if exists meal_register_users_permissions_shape;
alter table public.meal_register_users
  add constraint meal_register_users_permissions_shape check (
    jsonb_typeof(permissions) = 'object'
    and jsonb_typeof(permissions -> 'modules') = 'object'
    and jsonb_typeof(permissions -> 'actions') = 'object'
    and jsonb_typeof(permissions #> '{modules,dashboard}') = 'boolean'
    and jsonb_typeof(permissions #> '{modules,entries}') = 'boolean'
    and jsonb_typeof(permissions #> '{modules,reports}') = 'boolean'
    and jsonb_typeof(permissions #> '{modules,dropdowns}') = 'boolean'
    and jsonb_typeof(permissions #> '{modules,team}') = 'boolean'
    and jsonb_typeof(permissions #> '{actions,view}') = 'boolean'
    and jsonb_typeof(permissions #> '{actions,create}') = 'boolean'
    and jsonb_typeof(permissions #> '{actions,edit}') = 'boolean'
    and jsonb_typeof(permissions #> '{actions,delete}') = 'boolean'
    and jsonb_typeof(permissions #> '{actions,export}') = 'boolean'
    and jsonb_typeof(permissions #> '{actions,manage}') = 'boolean'
    and (
      not coalesce((permissions #>> '{actions,edit}')::boolean, false)
      and not coalesce((permissions #>> '{actions,delete}')::boolean, false)
      or coalesce((permissions #>> '{modules,entries}')::boolean, false)
        and coalesce((permissions #>> '{actions,view}')::boolean, false)
    )
    and (
      not coalesce((permissions #>> '{actions,export}')::boolean, false)
      or coalesce((permissions #>> '{modules,reports}')::boolean, false)
        and coalesce((permissions #>> '{actions,view}')::boolean, false)
    )
    and (role = 'admin' or not coalesce((permissions #>> '{modules,team}')::boolean, false))
  );

create index if not exists meal_register_users_active_role_idx
  on public.meal_register_users (active, role);

create or replace function public.can_meal_register(_module text, _action text)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.meal_register_users u
    where u.user_id = (select auth.uid())
      and (
        u.role = 'admin'
        or (
          u.active
          and coalesce((u.permissions -> 'modules' ->> _module)::boolean, false)
          and coalesce((u.permissions -> 'actions' ->> _action)::boolean, false)
        )
      )
  );
$$;

revoke all on function public.can_meal_register(text, text) from public, anon;
grant execute on function public.can_meal_register(text, text) to authenticated;

-- A staff member can read entries only through an enabled read module.
drop policy if exists "members manage meal entries" on public.meal_entries;
drop policy if exists "members read permitted meal entries" on public.meal_entries;
drop policy if exists "members create permitted meal entries" on public.meal_entries;
drop policy if exists "members edit permitted meal entries" on public.meal_entries;
drop policy if exists "members delete permitted meal entries" on public.meal_entries;

create policy "members read permitted meal entries"
  on public.meal_entries for select to authenticated
  using (
    owner_id = 'e74c1f48-4b93-4866-b3c1-813eb71c5bcf'::uuid
    and (
      (select public.can_meal_register('dashboard', 'view'))
      or (select public.can_meal_register('entries', 'view'))
      or (select public.can_meal_register('reports', 'view'))
    )
  );
create policy "members create permitted meal entries"
  on public.meal_entries for insert to authenticated
  with check (
    owner_id = 'e74c1f48-4b93-4866-b3c1-813eb71c5bcf'::uuid
    and (select public.can_meal_register('entries', 'create'))
  );
create policy "members edit permitted meal entries"
  on public.meal_entries for update to authenticated
  using (
    owner_id = 'e74c1f48-4b93-4866-b3c1-813eb71c5bcf'::uuid
    and (select public.can_meal_register('entries', 'edit'))
  )
  with check (
    owner_id = 'e74c1f48-4b93-4866-b3c1-813eb71c5bcf'::uuid
    and (select public.can_meal_register('entries', 'edit'))
  );
create policy "members delete permitted meal entries"
  on public.meal_entries for delete to authenticated
  using (
    owner_id = 'e74c1f48-4b93-4866-b3c1-813eb71c5bcf'::uuid
    and (select public.can_meal_register('entries', 'delete'))
  );

drop policy if exists "members read meal options" on public.meal_options;
drop policy if exists "admins manage meal options" on public.meal_options;
drop policy if exists "members read options for allowed modules" on public.meal_options;
drop policy if exists "members manage options with permission" on public.meal_options;
create policy "members read options for allowed modules"
  on public.meal_options for select to authenticated
  using (
    owner_id = 'e74c1f48-4b93-4866-b3c1-813eb71c5bcf'::uuid
    and (
      (select public.can_meal_register('entries', 'create'))
      or (select public.can_meal_register('entries', 'edit'))
      or (select public.can_meal_register('dropdowns', 'manage'))
    )
  );
create policy "members manage options with permission"
  on public.meal_options for all to authenticated
  using (
    owner_id = 'e74c1f48-4b93-4866-b3c1-813eb71c5bcf'::uuid
    and (select public.can_meal_register('dropdowns', 'manage'))
  )
  with check (
    owner_id = 'e74c1f48-4b93-4866-b3c1-813eb71c5bcf'::uuid
    and (select public.can_meal_register('dropdowns', 'manage'))
  );

-- Keep account profiles private to their owner and register admins.
drop policy if exists "users read own register membership" on public.meal_register_users;
create policy "users read own register membership"
  on public.meal_register_users for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_meal_register_admin()));

revoke insert, update, delete on public.meal_register_users from authenticated;
