-- Estimated servings: how many meal-prep containers a recipe's ingredients make
-- (worked out by the recipe reader), shown next to the servings the recipe states.
-- Run once in the Supabase dashboard: SQL Editor -> New query -> paste -> Run.

alter table public.recipes add column if not exists est_servings int;
-- The ingredient list the estimate was made from, so a changed list gets a fresh estimate.
alter table public.recipes add column if not exists est_servings_basis text;
