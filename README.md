# Meal Prep

A home-screen app for iPhone (it works on any phone) for saving meal preps from TikTok, Instagram Reels, YouTube and
recipe websites. Each saved meal gets its ingredients and steps pulled out automatically and is grouped by style
(Mexican, Pasta, Roast…). Partners have their own logins and share one household library.

**First time?** Follow [SETUP.md](SETUP.md).

## How it's built

| Part | Where | What it does |
|---|---|---|
| App | `src/` (React + Vite), hosted on GitHub Pages | The screens. Installs to the home screen as a web app. |
| Database & logins | Supabase, schema in `supabase/migrations/` | Accounts, households, recipes. Row-level security keeps each household's data private. |
| Recipe reader | `supabase/functions/extract-recipe/` | Reads the link (TikTok caption, YouTube description, recipe page data) and uses Claude to turn it into a clean recipe. |

## Changing the look

All colors, fonts, corner roundness and spacing are in **`src/theme.css`**. Layout and components are in
`src/app.css`. The icon is `public/favicon.svg`.

## Adding features later

Each section of the app is a folder in `src/features/` (`meals`, `household`, `settings`). To add one, such as a
meal plan, grocery list, calorie tracker or workouts:

1. Create `src/features/<name>/` with its screens.
2. Add its routes in `src/App.tsx`.
3. Add a tab in `src/features/registry.ts`. The planned ones are there already, commented out.
4. Add any tables in a new `supabase/migrations/00X_<name>.sql`, with the same household policies used for `recipes`.

The `profiles` table already has columns for the fitness features: goal, height, weight, body type, birth year and sex.

## Running it on a computer

```bash
cp .env.example .env.local   # fill in your Supabase URL and key
npm install
npm run dev
```

Recipe reader tests: `deno test supabase/functions/extract-recipe/sources_test.ts`
