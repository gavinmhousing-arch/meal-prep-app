-- Meal Prep app: households, profiles and recipes.
-- Run this once in the Supabase dashboard: SQL Editor -> New query -> paste -> Run.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Households: a couple (or family) shares one household and all its data.
-- ---------------------------------------------------------------------------
create table public.households (
  id          uuid primary key default gen_random_uuid(),
  name        text not null default 'Our household',
  invite_code text not null unique
              default upper(substr(encode(gen_random_bytes(8), 'hex'), 1, 8)),
  created_by  uuid references auth.users (id) on delete set null default auth.uid(),
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Profiles: one per login. The fitness columns are for the planned calorie
-- tracker and workout plans; the app does not use them yet.
-- ---------------------------------------------------------------------------
create table public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  household_id uuid references public.households (id) on delete set null,
  goal         text check (goal in ('build_muscle', 'lose_fat', 'maintain')),
  sex          text,
  birth_year   int,
  height_cm    numeric,
  weight_kg    numeric,
  body_type    text,
  created_at   timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Recipes: every saved meal prep, shared by the whole household.
-- ---------------------------------------------------------------------------
create table public.recipes (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households (id) on delete cascade,
  added_by      uuid references auth.users (id) on delete set null default auth.uid(),
  source_url    text,
  platform      text not null default 'other'
                check (platform in ('tiktok', 'instagram', 'youtube', 'website', 'other')),
  title         text not null,
  author        text,
  thumbnail_url text,
  style         text not null default 'Other',
  ingredients   text[] not null default '{}',
  instructions  text[] not null default '{}',
  servings      text,
  prep_time     text,
  notes         text,
  raw_text      text,
  favorite      boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index recipes_household_idx on public.recipes (household_id, style);

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function public.my_household_id()
returns uuid
language sql stable security definer set search_path = public
as $$
  select household_id from public.profiles where id = auth.uid();
$$;

-- Create a profile automatically when someone signs up.
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', split_part(new.email, '@', 1)));
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger recipes_touch before update on public.recipes
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Household actions (the only way to set a profile's household)
-- ---------------------------------------------------------------------------
create or replace function public.create_household(p_name text default null)
returns public.households
language plpgsql security definer set search_path = public
as $$
declare h public.households;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if public.my_household_id() is not null then
    raise exception 'You are already in a household';
  end if;
  insert into public.households (name, created_by)
  values (coalesce(nullif(trim(p_name), ''), 'Our household'), auth.uid())
  returning * into h;
  update public.profiles set household_id = h.id where id = auth.uid();
  return h;
end;
$$;

create or replace function public.join_household(p_code text)
returns public.households
language plpgsql security definer set search_path = public
as $$
declare h public.households;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if public.my_household_id() is not null then
    raise exception 'You are already in a household';
  end if;
  select * into h from public.households where invite_code = upper(trim(p_code));
  if h.id is null then raise exception 'No household has that invite code'; end if;
  update public.profiles set household_id = h.id where id = auth.uid();
  return h;
end;
$$;

create or replace function public.leave_household()
returns void
language sql security definer set search_path = public
as $$
  update public.profiles set household_id = null where id = auth.uid();
$$;

-- ---------------------------------------------------------------------------
-- Row level security: you only ever see your own household's data.
-- ---------------------------------------------------------------------------
alter table public.households enable row level security;
alter table public.profiles   enable row level security;
alter table public.recipes    enable row level security;

create policy "members read their household" on public.households
  for select using (id = public.my_household_id());
create policy "members rename their household" on public.households
  for update using (id = public.my_household_id());

create policy "read own and household profiles" on public.profiles
  for select using (id = auth.uid() or household_id = public.my_household_id());
create policy "update own profile" on public.profiles
  for update using (id = auth.uid());

-- household_id may only change through create/join/leave above.
revoke update on public.profiles from authenticated, anon;
grant update (display_name, goal, sex, birth_year, height_cm, weight_kg, body_type)
  on public.profiles to authenticated;
revoke update on public.households from authenticated, anon;
grant update (name) on public.households to authenticated;

create policy "household reads recipes" on public.recipes
  for select using (household_id = public.my_household_id());
create policy "household adds recipes" on public.recipes
  for insert with check (household_id = public.my_household_id());
create policy "household edits recipes" on public.recipes
  for update using (household_id = public.my_household_id())
  with check (household_id = public.my_household_id());
create policy "household deletes recipes" on public.recipes
  for delete using (household_id = public.my_household_id());

grant execute on function public.create_household(text) to authenticated;
grant execute on function public.join_household(text)   to authenticated;
grant execute on function public.leave_household()      to authenticated;

-- ---------------------------------------------------------------------------
-- Thumbnails: TikTok and Instagram picture links expire after a few days, so
-- the recipe reader saves a copy here. Files have random names.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('thumbnails', 'thumbnails', true)
on conflict (id) do nothing;
