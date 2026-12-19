-- Macros per serving, exactly as the recipe states them (or typed in by hand).
-- Run once in the Supabase dashboard: SQL Editor -> + (new tab) -> paste -> Run.
alter table public.recipes add column if not exists macro_calories int;
alter table public.recipes add column if not exists macro_protein  numeric(6,1);
alter table public.recipes add column if not exists macro_carbs    numeric(6,1);
alter table public.recipes add column if not exists macro_fat      numeric(6,1);

alter table public.recipes drop constraint if exists recipes_macros_check;
alter table public.recipes add constraint recipes_macros_check check (
  coalesce(macro_calories, 0) between 0 and 20000
  and coalesce(macro_protein, 0) between 0 and 2000
  and coalesce(macro_carbs, 0) between 0 and 2000
  and coalesce(macro_fat, 0) between 0 and 2000
);
