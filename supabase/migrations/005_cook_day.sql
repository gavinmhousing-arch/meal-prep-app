-- Cook-day reminders: which day to cook each of the week's meals, and how many
-- days it keeps in the fridge (meals later than that get frozen).
-- Run once in the Supabase dashboard: SQL Editor -> New query -> paste -> Run.

-- Empty means "automatic": the day of the batch's first meal, or the day before if that's a lunch.
alter table public.meal_batches add column if not exists cook_date date;

alter table public.meal_batches add column if not exists fridge_days int not null default 3;
alter table public.meal_batches drop constraint if exists meal_batches_fridge_days_check;
alter table public.meal_batches add constraint meal_batches_fridge_days_check check (fridge_days between 1 and 7);
