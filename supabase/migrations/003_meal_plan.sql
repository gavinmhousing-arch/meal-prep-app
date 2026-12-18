-- Weekly meal plan, shared by everyone in the household.
--
-- A batch is one cook of a saved recipe ("burrito bowls, 10 servings"). It can
-- cover any mix of lunches and dinners, e.g. a big Sunday cook eaten all week.
-- A weeknight dinner is simply a batch that covers one meal.
-- Each planned meal is either part of a batch, or free text ("Eat out").
--
-- Run once in the Supabase dashboard: SQL Editor -> New query -> paste -> Run.

-- Clears out an earlier test version of the meal plan, if you ran one.
drop table if exists public.meal_plan_entries cascade;
drop table if exists public.meal_batches cascade;

create table public.meal_batches (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  recipe_id    uuid not null references public.recipes (id) on delete cascade,
  servings     int check (servings is null or servings between 1 and 200), -- how many servings you make
  added_by     uuid references auth.users (id) on delete set null default auth.uid(),
  created_at   timestamptz not null default now()
);

create table public.meal_plan_entries (
  id                  uuid primary key default gen_random_uuid(),
  household_id        uuid not null references public.households (id) on delete cascade,
  plan_date           date not null,
  slot                text not null check (slot in ('lunch', 'dinner')),
  batch_id            uuid references public.meal_batches (id) on delete cascade,
  label               text,
  -- For free-text meals later on: a rough calorie guess per person.
  calories_per_person int check (calories_per_person is null or calories_per_person between 0 and 10000),
  added_by            uuid references auth.users (id) on delete set null default auth.uid(),
  created_at          timestamptz not null default now(),
  constraint batch_or_text check (batch_id is not null or coalesce(trim(label), '') <> '')
);

create index meal_plan_household_date_idx on public.meal_plan_entries (household_id, plan_date);
create index meal_plan_batch_idx on public.meal_plan_entries (batch_id);

-- A batch that no longer covers any meal is removed.
create or replace function public.drop_empty_batch()
returns trigger language plpgsql set search_path = public as $$
begin
  if old.batch_id is null then return null; end if;
  if tg_op = 'UPDATE' then
    if new.batch_id is not distinct from old.batch_id then return null; end if;
  end if;
  delete from public.meal_batches b
  where b.id = old.batch_id
    and not exists (select 1 from public.meal_plan_entries e where e.batch_id = old.batch_id);
  return null;
end;
$$;

create trigger meal_plan_drop_empty_batch
  after update of batch_id or delete on public.meal_plan_entries
  for each row execute function public.drop_empty_batch();

alter table public.meal_batches      enable row level security;
alter table public.meal_plan_entries enable row level security;

create policy "household reads batches" on public.meal_batches
  for select using (household_id = public.my_household_id());
create policy "household adds batches" on public.meal_batches
  for insert with check (household_id = public.my_household_id());
create policy "household edits batches" on public.meal_batches
  for update using (household_id = public.my_household_id())
  with check (household_id = public.my_household_id());
create policy "household removes batches" on public.meal_batches
  for delete using (household_id = public.my_household_id());

create policy "household reads plan" on public.meal_plan_entries
  for select using (household_id = public.my_household_id());
create policy "household adds to plan" on public.meal_plan_entries
  for insert with check (household_id = public.my_household_id());
create policy "household edits plan" on public.meal_plan_entries
  for update using (household_id = public.my_household_id())
  with check (household_id = public.my_household_id());
create policy "household removes from plan" on public.meal_plan_entries
  for delete using (household_id = public.my_household_id());

-- Newer Supabase projects need these as well as the policies above.
grant select, insert, update, delete on public.meal_batches      to authenticated;
grant select, insert, update, delete on public.meal_plan_entries to authenticated;
