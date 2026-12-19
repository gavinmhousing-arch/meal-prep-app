-- Grocery list: one list per shopping trip, built from the meals cooked
-- between that shopping day and the next. Shared by the household, and
-- checkmarks sync live between phones.
-- Run once in the Supabase dashboard: SQL Editor -> New query -> paste -> Run.

-- Which day the household shops (0 = Sunday ... 6 = Saturday).
alter table public.households add column if not exists shop_day int not null default 0;
alter table public.households drop constraint if exists households_shop_day_check;
alter table public.households add constraint households_shop_day_check check (shop_day between 0 and 6);
grant update (shop_day) on public.households to authenticated;

create table if not exists public.grocery_lists (
  id             uuid primary key default gen_random_uuid(),
  household_id   uuid not null references public.households (id) on delete cascade,
  trip_date      date not null,           -- the shopping day
  covers_to      date not null,           -- last day of meals this trip covers
  plan_signature text,                    -- what the meal plan looked like when the list was built
  built_at       timestamptz not null default now(),
  unique (household_id, trip_date)
);

create table if not exists public.grocery_items (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  list_id      uuid not null references public.grocery_lists (id) on delete cascade,
  name         text not null,
  amount       text,
  section      text not null default 'Other',
  for_meals    text[] not null default '{}',
  is_staple    boolean not null default false, -- shown under "Check you have"
  manual       boolean not null default false, -- added by hand; kept when the list is updated
  is_new       boolean not null default false, -- added by the last "Update list"
  checked      boolean not null default false,
  checked_by   uuid references auth.users (id) on delete set null,
  sort         int not null default 0,
  created_at   timestamptz not null default now()
);

create index if not exists grocery_items_list_idx on public.grocery_items (list_id, sort);

alter table public.grocery_lists enable row level security;
alter table public.grocery_items enable row level security;

drop policy if exists "household reads lists" on public.grocery_lists;
drop policy if exists "household adds lists" on public.grocery_lists;
drop policy if exists "household edits lists" on public.grocery_lists;
drop policy if exists "household removes lists" on public.grocery_lists;
create policy "household reads lists" on public.grocery_lists
  for select using (household_id = public.my_household_id());
create policy "household adds lists" on public.grocery_lists
  for insert with check (household_id = public.my_household_id());
create policy "household edits lists" on public.grocery_lists
  for update using (household_id = public.my_household_id())
  with check (household_id = public.my_household_id());
create policy "household removes lists" on public.grocery_lists
  for delete using (household_id = public.my_household_id());

drop policy if exists "household reads items" on public.grocery_items;
drop policy if exists "household adds items" on public.grocery_items;
drop policy if exists "household edits items" on public.grocery_items;
drop policy if exists "household removes items" on public.grocery_items;
create policy "household reads items" on public.grocery_items
  for select using (household_id = public.my_household_id());
create policy "household adds items" on public.grocery_items
  for insert with check (household_id = public.my_household_id());
create policy "household edits items" on public.grocery_items
  for update using (household_id = public.my_household_id())
  with check (household_id = public.my_household_id());
create policy "household removes items" on public.grocery_items
  for delete using (household_id = public.my_household_id());

-- Newer Supabase projects need these as well as the policies above.
grant select, insert, update, delete on public.grocery_lists to authenticated;
grant select, insert, update, delete on public.grocery_items to authenticated;

-- Live updates: a checkmark on one phone shows up on the other.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'grocery_items'
  ) then
    alter publication supabase_realtime add table public.grocery_items;
  end if;
end $$;
