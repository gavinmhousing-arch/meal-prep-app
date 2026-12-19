-- Calorie tracker (step 1). Everything here is private to each person:
-- only you can see or change your own goal, food log and weight.
-- Run once in the Supabase dashboard: SQL Editor -> + (new tab) -> paste -> Run.

-- Your body stats and goal. Calories/macros are worked out in the app unless you type your own.
create table if not exists public.nutrition_goals (
  user_id         uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  sex             text check (sex in ('male', 'female')),
  birth_year      int check (birth_year between 1900 and 2100),
  height_cm       numeric(5,1) check (height_cm between 90 and 250),
  weight_kg       numeric(5,1) check (weight_kg between 25 and 350),
  activity        text not null default 'light'
                  check (activity in ('sedentary', 'light', 'moderate', 'active', 'very_active')),
  goal            text not null default 'maintain' check (goal in ('lose_fat', 'build_muscle', 'maintain')),
  custom_calories int check (custom_calories between 800 and 8000),   -- your own numbers, if set
  custom_protein  int check (custom_protein between 0 and 600),
  custom_carbs    int check (custom_carbs between 0 and 1200),
  custom_fat      int check (custom_fat between 0 and 500),
  lunch_share     int not null default 45 check (lunch_share between 20 and 80), -- for meal-plan portions (step 2)
  updated_at      timestamptz not null default now()
);

-- Breakfast, snacks and anything else that isn't from the meal plan.
create table if not exists public.food_logs (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  log_date    date not null,
  description text not null check (length(description) between 1 and 500),
  calories    int not null default 0 check (calories between 0 and 10000),
  protein     numeric(6,1) check (protein between 0 and 1000),
  carbs       numeric(6,1) check (carbs between 0 and 2000),
  fat         numeric(6,1) check (fat between 0 and 1000),
  estimated   boolean not null default true, -- counted by Claude; false once you fix the numbers
  created_at  timestamptz not null default now()
);
create index if not exists food_logs_user_date_idx on public.food_logs (user_id, log_date);

-- Planned lunches/dinners count automatically; a row here records a change (servings 0 = skipped).
create table if not exists public.plan_meal_logs (
  user_id  uuid not null default auth.uid() references auth.users (id) on delete cascade,
  entry_id uuid not null references public.meal_plan_entries (id) on delete cascade,
  servings numeric(4,2) not null check (servings between 0 and 10),
  primary key (user_id, entry_id)
);

create table if not exists public.weight_logs (
  user_id   uuid not null default auth.uid() references auth.users (id) on delete cascade,
  logged_on date not null,
  weight_kg numeric(5,1) not null check (weight_kg between 25 and 350),
  primary key (user_id, logged_on)
);

-- Recipe macros Claude estimated from the ingredients (shown as "estimated").
alter table public.recipes add column if not exists macros_estimated boolean not null default false;

-- Only you: every row is yours or invisible.
do $$
declare t text;
begin
  foreach t in array array['nutrition_goals', 'food_logs', 'plan_meal_logs', 'weight_logs'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "own rows" on public.%I', t);
    execute format(
      'create policy "own rows" on public.%I for all using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;
