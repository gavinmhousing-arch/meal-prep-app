# Meal Prep app: project notes

The repository owner and their wife use this app together, each with their own login, sharing one household.
They have no Mac and use an iPhone, and much of their setup is done on the phone. They're new to
coding: explain steps plainly, one at a time, with exact menu names, and ask before big decisions.

## What it is

A home-screen web app (PWA) for iPhone. You save meal-prep recipes found on TikTok, Instagram Reels,
YouTube and recipe websites. A link becomes a recipe with title, style, ingredients, steps, servings and
time, extracted by Claude. Meals are grouped by style (Mexican, Pasta, Roast…) and shared within a household.

## Where everything lives

| Part | Location |
|---|---|
| Code | GitHub `gavinmhousing-arch/meal-prep-app` (public, so GitHub Pages is free), branch `main` |
| Live app | https://gavinmhousing-arch.github.io/meal-prep-app/ (GitHub Pages, built by `.github/workflows/deploy-app.yml`) |
| Database, logins, storage | Supabase project `meal-prep`, ref `uqtfaaerhzbgwcajljha` |
| Recipe reader | Supabase Edge Function `extract-recipe` (`supabase/functions/extract-recipe/`), deployed by `.github/workflows/deploy-recipe-reader.yml` |
| AI | Claude API (console.anthropic.com), prepaid credit; key stored only as Supabase secret `ANTHROPIC_API_KEY` |

GitHub Actions settings: secret `SUPABASE_ACCESS_TOKEN` (scoped to this project, Edge Functions write);
variables `SUPABASE_PROJECT_REF`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`. Pages source = GitHub Actions.
Pushing to `main` redeploys automatically: changes under `supabase/functions/**` redeploy the reader,
everything else redeploys the app. Database changes are not automatic: the owner pastes SQL into the Supabase SQL Editor.

## Code map

- `src/theme.css`: all colors, fonts, radius and spacing. Restyle here. `src/app.css` holds layout and components.
- `src/App.tsx`: routes (HashRouter, so links look like `#/meals/new`). `src/features/registry.ts`: bottom tabs.
- `src/features/meals/`: list (grouped by style, search, favorites), add/edit form (`MealForm.tsx`), detail, data API.
  **Recipes from photos**: Add a meal takes up to 6 photos (camera or library: cookbook pages, screenshots, handwritten
  cards, video screenshots), shrunk on the phone to JPEG, 1568 px long edge (`photos.ts`), and sent with any link/text.
  The reader suggests which photo shows the dish; the user picks the meal picture (or none) on Check & save, and only
  that one is saved (reader's `picture` mode, `thumbnails` bucket). Page photos aren't kept. Unclear readings come back
  as "Check this: …" notes and "(?)" in the text.
  **Macros** (`macros.ts`): `recipes.macro_calories/protein/carbs/fat` are per serving **exactly as the recipe states**
  (the reader copies them only when stated, never estimates; editable on the form; blank = not given). The Meals tab
  shows them unchanged. The plan works in meal-prep servings (containers): per container = per serving × the recipe's
  stated servings ÷ `est_servings` (`perContainer`, marked "est." when converted); the batch screen also shows the whole
  batch. The future calorie tracker multiplies per-container macros by the servings each person eats (owner's wish:
  Meals tab stays constant, tracker shows what you actually eat). Groceries already scale with batch servings.
  `servings.ts`: **estimated servings** (meal-prep containers the ingredients make: ~5–6 oz cooked protein + carbs/veg,
  ~500–650 cal), stored as `recipes.est_servings` with `est_servings_basis` (the ingredient list it came from). Shown beside
  the recipe's stated servings on cards, the meal page and the planner, and used as the default batch servings. New
  meals and changed ingredients are re-estimated on the meal page; the list offers "Estimate all" for meals without one.
- `src/features/plan/`: weekly meal plan built on **batches** (one cook of a recipe, with servings, for a week).
  `MealPlan.tsx`: "This week's meals" (the week's batches, how many meals each makes, how many are placed) with
  **Plan my week**, then Sun–Sat days with Lunch/Dinner (`?week=YYYY-MM-DD`). `planner.ts`: pure placement logic
  (meals per batch = floor(servings / household size); keeps hand-set entries and past days; replaces earlier `auto`
  entries from today on; a batch starts as **dinner on its cook day** (set cook day, or the dinner where the planner
  starts it) and only fills later slots; fills earliest free slots, avoiding the same batch back-to-back and preferring
  already-cooked batches over starting new ones). `BatchForm.tsx`: add/edit a week's
  meal (`/plan/batch/new?week=`, `/plan/batch/:id`). `PlanEntryForm.tsx`: one slot by hand (`/plan/add?date=&slot=` or `?recipe=`,
  `/plan/entry/:id`); hand edits set `auto = false`. `storage.ts`: cook day (set, or automatic = first meal's day, the day
  before if it's a lunch) and fridge life; meals more than `fridge_days` after cooking are frozen. Day cards show
  "Cook …" (with portions to freeze) and "Tonight: move … to the fridge" reminders; meals show "From the freezer".
  `dates.ts` (`byMealTime` sorts lunch before dinner; don't sort slots alphabetically), `api.ts`. Meal detail has "Add to meal plan".
- `src/features/grocery/`: grocery list per **shopping trip**. `households.shop_day` (0 = Sunday, set in Settings → Grocery
  shopping) starts a trip; a trip covers batches whose cook day (or week start) falls from the shop day to the day before the
  next one (`trip.ts`: `defaultTrip` shows the current trip, or the next one on the shop day and the day before; `TRIP_DAYS`
  is the one place to change for other schedules). Each batch's ingredients are scaled by servings ÷ estimated servings
  (`scaleFor`). **Build grocery list** sends the trip's recipes to the reader's grocery mode; Claude merges and sorts them
  into store sections and marks staples ("Check you have", collapsed). `planSignature` notices plan changes and shows
  **Update list**, which keeps hand-added items and carries checkmarks over by name (new items get a "New" tag). Items sync
  live between phones (Supabase Realtime on `grocery_items`). Route `/grocery?trip=YYYY-MM-DD`.
- `src/features/track/`: **calorie tracker** (Track tab), private to each person. `nutrition.ts`: targets from
  `nutrition_goals` (Mifflin-St Jeor × activity, −500 lose fat / +300 build muscle, floors 1500 m / 1200 f; protein
  1 g/lb (0.8 maintain), fat 27%, carbs the rest; own numbers override; uses the latest logged weight; US units on screen,
  metric stored). `day.ts`: planned lunches/dinners count automatically at `planned` servings (1 for now; step 2 = portions),
  `plan_meal_logs` stores changes (0 = skipped); free-text plan entries count only with `calories_per_person`.
  `TrackPage.tsx` (`/track?date=`): totals vs targets, plan meals (tap to change servings), breakfast & snacks (typed →
  reader's `food` mode → editable preview → log; "Log again" chips), weight with `WeightChart.tsx` (90 days).
  `GoalForm.tsx` (`/track/goal`), which also logs a changed weight for today. Recipes without macros get them estimated
  (reader's `macros` mode → whole recipe ÷ stated servings, else est. servings; `recipes.macros_estimated`) when added
  to the plan (`plan/api.ts` `createBatch`) or seen on Track.
- `src/features/household/`: sign-in/up, create/join household. `src/features/settings/`: invite code, shortcut help, backup export.
- `src/lib/session.tsx`: session, profile, household and members context. `src/lib/supabase.ts`: client.
- `supabase/migrations/001_init.sql`: tables `households`, `profiles`, `recipes`; RLS by `my_household_id()`;
  RPCs `create_household`, `join_household`, `leave_household`; signup trigger; public `thumbnails` bucket.
  `002_grants.sql`: table grants (see Lessons learned). `003_meal_plan.sql`: tables `meal_batches`
  (`recipe_id`, `servings` made) and `meal_plan_entries` (`plan_date`, `slot` lunch/dinner, `batch_id` or free-text `label`,
  unused-for-now `calories_per_person`); household RLS and grants. `004_week_meals.sql`: `meal_batches.week_start` (Sunday),
  `meal_plan_entries.auto` (placed by Plan my week), and drops 003's empty-batch trigger (batches may have no entries). `005_cook_day.sql`: `meal_batches.cook_date`
  (null = automatic) and `fridge_days` (default 3, 1–7). `006_servings_estimate.sql`: `recipes.est_servings`, `est_servings_basis`.
  `007_grocery.sql`: `households.shop_day`, tables `grocery_lists` (one per household + `trip_date`, with `plan_signature`)
  and `grocery_items` (section, `for_meals`, `is_staple`, `manual`, `is_new`, `checked`), added to the `supabase_realtime` publication.
  `008_macros.sql`: `recipes.macro_calories` (int), `macro_protein/carbs/fat` (numeric, grams), per serving.
  `009_tracker.sql`: `nutrition_goals` (one per user), `food_logs`, `plan_meal_logs`, `weight_logs`, all RLS
  `user_id = auth.uid()` (private, not household); `recipes.macros_estimated`.
  SQL is tested locally with Postgres 16 (`/usr/lib/postgresql/16`) and a stub `auth` schema (role `authenticated`,
  `auth.uid()` from `request.uid`). Planner logic can be checked with `npx tsx` scripts.
- `supabase/functions/extract-recipe/sources.ts`: reads links (no Deno-only APIs). `index.ts`: calls Claude
  (`claude-opus-5-5`, effort low, structured output via `betaZodOutputFormat`, server-side fallback
  `fallbacks: "default"`), returns `estimated_servings`, has an estimate-only mode (`{ mode: "estimate", ingredients }`), a grocery mode (`{ mode: "grocery", recipes: [{ title, ingredients, scale }] }`), photo input (`photos: [base64 JPEG]`,
  with `picture_photo` and `unclear` in the answer), a `picture` mode (`{ mode: "picture", image }`, saves a JPEG to Storage), `food` (`{ mode: "food", text }`) and `macros`
  (`{ mode: "macros", ingredients }`) modes for the tracker, and copies thumbnails into Storage because TikTok and Instagram image links expire.
- Tests: `deno test supabase/functions/extract-recipe/sources_test.ts` (Deno runs via `npx -y deno`; also `deno check index.ts`). App checks: `npx tsc -b`, `npm run build`.

## Lessons learned (problems already hit and fixed)

1. **Supabase URL copied with `/rest/v1/`** broke sign-up ("Invalid path specified in request URL").
   `src/lib/supabase.ts` now strips that suffix and trailing slashes.
2. **Newer Supabase projects don't grant table access by default.** RLS alone isn't enough: tables need
   `grant select/insert/...` to `authenticated` (`002_grants.sql`). Without the grants, the app showed the household setup
   screen after the household already existed ("You are already in a household"). Every new table needs grants **and** RLS policies.
3. **TikTok short links** (`tiktok.com/t/…`, `vm.tiktok.com/…`) gave an empty caption. The reader now resolves them with a
   desktop user agent, tries oEmbed with several URL forms, and falls back to the caption in the page's JSON.
4. The Supabase CLI in CI needs `--yes` on `functions deploy`, because it can't ask for confirmation there.
5. On iPhone, the home-screen app and Safari keep **separate logins**: add to the Home Screen first, then sign up.
   The share Shortcut opens Safari, so the user signs in there too.
6. Email confirmation is **off** in Supabase Auth, and Site URL = the GitHub Pages address.
7. The Claude Code sandbox can't reach `*.github.io` or TikTok, so live checks happen on the owner's phone.
   GitHub Actions logs and runs are readable through `gh api` (REST only, no GraphQL).

## Known limits

- Instagram usually hides most of a caption, so users paste it into the caption box.
- If a recipe is only spoken in the video, only the link, title and thumbnail are saved.
- The Supabase free plan pauses a project after about a week of no use; opening the app wakes it.
- Each extraction costs about 1–4¢ on Opus 5.5. Switching `MODEL` to `claude-haiku-5-5` makes it far cheaper.

## Roadmap (owner's ideas, in suggested order)

1. ~~Weekly meal plan~~: done (`src/features/plan/`).
2. ~~Grocery list~~: done (`src/features/grocery/`).
3. ~~Recipes from photos~~: done (Add a meal → Add photos). Confirmed on a real photo, macros included (Dec 2026).
4. **Calorie / macro tracker**: step 1 done (`src/features/track/`). **Step 2 next**: per-person portions in the plan (design below).
   Owner chose (Dec 2026): calculated goal with override; describe food → Claude counts; plan meals counted as planned;
   private per person; weight log with trend; same goal every day until workout plans; Claude estimates missing recipe macros.
5. **Workout plans**: per person, based on body type and goal (build muscle or lose fat).
   `profiles` already has `goal`, `sex`, `birth_year`, `height_cm`, `weight_kg` and `body_type`.

### Decided design: per-person portions in the meal plan (build after 4 and 5)

Agreed with the owner (Dec 2026). The plan will show, for each meal, how much each person eats to hit their goal.
- **Shown as servings + calories** per person, e.g. "You: 1.5 servings (720 cal) · Wife: 0.75 (360 cal)".
- **Recipe nutrition**: macros stated by the recipe are already saved (`008_macros.sql`) and come first; otherwise from a food database (USDA FoodData Central): Claude parses each ingredient into a food + grams,
  picks a USDA match, and the user **confirms or fixes each match and amount**. No barcodes or batch weighing for now.
- **Daily target** = the person's calorie goal (from their goal: build muscle / lose fat / maintain). The workout-day bonus
  waits for workout plans (owner chose the same goal every day until then).
- **Privacy**: goals and logs are private (RLS per user). The plan shows both people's portions, so step 2 needs a
  `security definer` function that returns only each member's lunch/dinner calorie budget, never stats or logs.
- **Lunch + dinner get what's left** after that day's logged breakfast/snacks. Days not logged yet use the person's usual
  (2-week average of logs; 500 cal until there's history) and show "estimated" until logged.
- **Left-over calories split 45% lunch / 55% dinner**, adjustable per person.
- **Both people always eat the same food in a slot**: no per-person entries.
- **Free-text entries** ("Eat out") get an optional calories-per-person guess; without one they show "not counted".
- **Batches**: a recipe cooked once (e.g. a big Sunday cook) covers any mix of lunches and dinners that week. A weeknight dinner is
  a batch covering one slot. The **user sets the servings made**; the app splits them across every meal and person by goal,
  and warns if short or over, with a one-tap fix ("1 serving short of your goals – make 5?").
  **Step 1 is built** (Plan my week, 1 serving per person per meal). **Step 2** (owner agreed): once goals and recipe calories
  exist, meals per batch come from portions, the planner suggests how many servings to cook, and flags which week's meal
  needs "a little extra" when cooked. The tables already fit this: batches + entries exist; later add per-person goal settings, recipe nutrition
  (ingredient ↔ USDA match table) and food logs as new tables. Portions are computed, not stored.

How to add a section: create `src/features/<name>/`, add routes in `src/App.tsx`, and uncomment or add a tab in
`src/features/registry.ts`. Put new tables in `supabase/migrations/00X_<name>.sql` with household RLS **and grants**,
and give the owner the SQL to run.

## Working conventions

- Commit to `main` (a solo project with auto-deploy). After pushing, check the workflow run with `gh api`.
- Never put secrets in the repo; the publishable Supabase key and project ref are fine.
- Keep `SETUP.md` accurate when setup steps change.
