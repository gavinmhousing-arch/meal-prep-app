-- Weekly meal plan: which meal you're having for lunch or dinner on each day.
-- Shared by everyone in the household.
-- Run once in the Supabase dashboard: SQL Editor -> New query -> paste -> Run.

create table public.meal_plan_entries (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  plan_date    date not null,
  slot         text not null check (slot in ('lunch', 'dinner')),
  -- Either a saved meal, or free text like "Leftovers" or "Eat out".
  recipe_id    uuid references public.recipes (id) on delete cascade,
  label        text,
  servings     int check (servings is null or servings between 1 and 99),
  added_by     uuid references auth.users (id) on delete set null default auth.uid(),
  created_at   timestamptz not null default now(),
  constraint meal_or_text check (recipe_id is not null or coalesce(trim(label), '') <> '')
);

create index meal_plan_household_date_idx on public.meal_plan_entries (household_id, plan_date);

alter table public.meal_plan_entries enable row level security;

create policy "household reads plan" on public.meal_plan_entries
  for select using (household_id = public.my_household_id());
create policy "household adds to plan" on public.meal_plan_entries
  for insert with check (household_id = public.my_household_id());
create policy "household edits plan" on public.meal_plan_entries
  for update using (household_id = public.my_household_id())
  with check (household_id = public.my_household_id());
create policy "household removes from plan" on public.meal_plan_entries
  for delete using (household_id = public.my_household_id());

-- Newer Supabase projects need this as well as the policies above.
grant select, insert, update, delete on public.meal_plan_entries to authenticated;
