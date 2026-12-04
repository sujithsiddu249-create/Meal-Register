-- Update the fixed service areas and make plate counts explicit.
-- Historical distributed plate counts are retained. Since older rows did not
-- record the total prepared count, total_plates remains NULL for those rows;
-- balance_plates is generated and therefore also NULL until a total is known.

do $$
declare
  area_constraint record;
begin
  for area_constraint in
    select conname
    from pg_constraint
    where conrelid = 'public.meal_entries'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%area%'
  loop
    execute format('alter table public.meal_entries drop constraint %I', area_constraint.conname);
  end loop;
end;
$$;

update public.meal_entries
set area = 'Isnapur'
where area = 'Ismailpur';

alter table public.meal_entries
  add constraint meal_entries_area_check
  check (area in ('Miyapur', 'Chandanagar', 'Patancheru', 'Isnapur'));

alter table public.meal_entries
  drop constraint if exists meal_entries_plates_check;

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'meal_entries' and column_name = 'plates'
  ) and not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'meal_entries' and column_name = 'distributed_plates'
  ) then
    alter table public.meal_entries rename column plates to distributed_plates;
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'meal_entries' and column_name = 'total_plates'
  ) then
    alter table public.meal_entries add column total_plates integer;
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'meal_entries' and column_name = 'balance_plates'
  ) then
    alter table public.meal_entries
      add column balance_plates integer generated always as (total_plates - distributed_plates) stored;
  end if;
end;
$$;

alter table public.meal_entries
  drop constraint if exists meal_entries_distributed_plates_check,
  drop constraint if exists meal_entries_total_plates_check,
  drop constraint if exists meal_entries_plate_balance_check;
alter table public.meal_entries
  add constraint meal_entries_distributed_plates_check
  check (distributed_plates >= 0),
  add constraint meal_entries_total_plates_check
  check (total_plates is null or total_plates >= 0),
  add constraint meal_entries_plate_balance_check
  check (total_plates is null or distributed_plates <= total_plates);
