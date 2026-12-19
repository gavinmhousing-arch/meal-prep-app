-- "This week's meals" and the "Plan my week" button.
-- Batches now belong to a week (so they can be listed before they're placed on
-- any day), and planned meals remember whether the planner placed them, so
-- re-planning keeps anything you changed by hand.
-- Run once in the Supabase dashboard: SQL Editor -> New query -> paste -> Run.

alter table public.meal_batches add column if not exists week_start date;

-- Existing batches belong to the week (starting Sunday) of their first meal.
update public.meal_batches b
set week_start = coalesce(
  (select min(e.plan_date - extract(dow from e.plan_date)::int) from public.meal_plan_entries e where e.batch_id = b.id),
  b.created_at::date - extract(dow from b.created_at)::int)
where week_start is null;

alter table public.meal_batches alter column week_start set not null;
create index if not exists meal_batches_week_idx on public.meal_batches (household_id, week_start);

alter table public.meal_plan_entries add column if not exists auto boolean not null default false;

-- A batch now stays on "This week's meals" even when it isn't on any day yet,
-- so it is no longer removed automatically.
drop trigger if exists meal_plan_drop_empty_batch on public.meal_plan_entries;
drop function if exists public.drop_empty_batch();
