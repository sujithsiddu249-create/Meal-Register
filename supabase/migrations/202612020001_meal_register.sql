-- Meal distribution register schema. No rows are seeded with assumed menu data.
-- BEFORE APPLYING: replace every OWNER_AUTH_USER_UUID with the UUID of the
-- manually-created owner account (Supabase Dashboard > Authentication > Users).
-- This intentionally binds access to one account, independent of UI visibility.

create extension if not exists pgcrypto;

create table if not exists public.meal_options (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default 'e74c1f48-4b93-4866-b3c1-813eb71c5bcf'::uuid,
  category text not null check (category in ('food', 'curry')),
  name text not null check (length(trim(name)) between 1 and 80),
  sort_order integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint meal_options_owner_category_name_unique unique (owner_id, category, name),
  constraint meal_options_owner_id_id_unique unique (owner_id, id)
);

create table if not exists public.meal_entries (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default 'e74c1f48-4b93-4866-b3c1-813eb71c5bcf'::uuid,
  entry_date date not null,
  area text not null check (area in ('Miyapur', 'Chandanagar', 'Patancheru', 'Isnapur')),
  food_option_id uuid not null,
  curry_option_id uuid not null,
  -- Snapshot labels intentionally remain stable if a dropdown item is renamed.
  food_name text not null check (length(trim(food_name)) between 1 and 80),
  curry_name text not null check (length(trim(curry_name)) between 1 and 80),
  food_kg numeric(10,2) not null check (food_kg >= 0),
  curry_kg numeric(10,2) not null check (curry_kg >= 0),
  total_plates integer not null check (total_plates >= 0),
  distributed_plates integer not null check (distributed_plates >= 0),
  balance_plates integer generated always as (total_plates - distributed_plates) stored,
  water_cans integer not null default 0 check (water_cans >= 0),
  remarks text check (remarks is null or length(remarks) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint meal_entries_plate_balance_check check (distributed_plates <= total_plates),
  constraint meal_entries_food_option_fk foreign key (owner_id, food_option_id)
    references public.meal_options(owner_id, id) on delete restrict,
  constraint meal_entries_curry_option_fk foreign key (owner_id, curry_option_id)
    references public.meal_options(owner_id, id) on delete restrict
);

create index if not exists meal_entries_owner_date_idx on public.meal_entries (owner_id, entry_date desc, created_at desc);
create index if not exists meal_entries_owner_area_date_idx on public.meal_entries (owner_id, area, entry_date desc);
create index if not exists meal_options_owner_category_active_order_idx on public.meal_options (owner_id, category, active, sort_order, name);

alter table public.meal_options enable row level security;
alter table public.meal_entries enable row level security;

drop policy if exists "single owner manages meal options" on public.meal_options;
create policy "single owner manages meal options"
  on public.meal_options for all to authenticated
  using (auth.uid() = 'e74c1f48-4b93-4866-b3c1-813eb71c5bcf'::uuid and owner_id = auth.uid())
  with check (auth.uid() = 'e74c1f48-4b93-4866-b3c1-813eb71c5bcf'::uuid and owner_id = auth.uid());

drop policy if exists "single owner manages meal entries" on public.meal_entries;
create policy "single owner manages meal entries"
  on public.meal_entries for all to authenticated
  using (auth.uid() = 'e74c1f48-4b93-4866-b3c1-813eb71c5bcf'::uuid and owner_id = auth.uid())
  with check (auth.uid() = 'e74c1f48-4b93-4866-b3c1-813eb71c5bcf'::uuid and owner_id = auth.uid());

-- Keep updated_at accurate for both tables.
create or replace function public.set_meal_register_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists meal_options_updated_at on public.meal_options;
create trigger meal_options_updated_at before update on public.meal_options
for each row execute function public.set_meal_register_updated_at();
drop trigger if exists meal_entries_updated_at on public.meal_entries;
create trigger meal_entries_updated_at before update on public.meal_entries
for each row execute function public.set_meal_register_updated_at();

-- Ensure selected ids belong to this owner and the expected category, and are
-- active for newly written records. Snapshots on existing entries are untouched.
create or replace function public.validate_meal_entry_options()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  food_ok boolean;
  curry_ok boolean;
  keep_food boolean := false;
  keep_curry boolean := false;
begin
  select o.active into food_ok from public.meal_options o where o.id = new.food_option_id
    and o.owner_id = new.owner_id and o.category = 'food';
  select o.active into curry_ok from public.meal_options o where o.id = new.curry_option_id
    and o.owner_id = new.owner_id and o.category = 'curry';
  if tg_op = 'UPDATE' then
    keep_food := new.food_option_id = old.food_option_id;
    keep_curry := new.curry_option_id = old.curry_option_id;
  end if;
  if not coalesce(food_ok, false) and not keep_food then
    raise exception 'Choose an active food item.' using errcode = '23514';
  end if;
  if not coalesce(curry_ok, false) and not keep_curry then
    raise exception 'Choose an active accompaniment.' using errcode = '23514';
  end if;
  return new;
end;
$$;
drop trigger if exists meal_entries_validate_options on public.meal_entries;
create trigger meal_entries_validate_options before insert or update of food_option_id, curry_option_id, owner_id
on public.meal_entries for each row execute function public.validate_meal_entry_options();

-- Do not grant public/anon access. Authenticated access is narrowed by RLS.
revoke all on public.meal_options, public.meal_entries from anon;
grant select, insert, update, delete on public.meal_options, public.meal_entries to authenticated;
