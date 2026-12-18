-- Newer Supabase projects don't let signed-in users reach tables until access
-- is granted. Row level security (in 001_init.sql) still limits every row to
-- your own household.
-- Run once in the Supabase dashboard: SQL Editor -> New query -> paste -> Run.

grant usage on schema public to authenticated;

grant select on public.households to authenticated;
grant select on public.profiles   to authenticated;
grant select, insert, update, delete on public.recipes to authenticated;

grant execute on function public.my_household_id() to authenticated;
