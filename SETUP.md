# Setting up Meal Prep

You can do all of this in a web browser. It takes about 30 minutes, and you only do it once.
`YOUR-NAME` below means your GitHub username.

---

## 1. GitHub: where the app lives

1. Make a free account at **github.com**.
2. Claude puts the code in a repository there called `meal-prep-app`.

## 2. Supabase: logins and the shared database

1. Go to **supabase.com** → **Start your project**. You can sign in with your GitHub account.
2. Click **New project**. Name it `meal-prep`, pick a database password (save it somewhere), and choose the region nearest you. Wait about a minute for it to finish.
3. Open **SQL Editor** → **New query**. Paste in everything from
   [`supabase/migrations/001_init.sql`](supabase/migrations/001_init.sql) and click **Run**. You should see "Success". Then do the same, one at a time and in order, with
   [`supabase/migrations/002_grants.sql`](supabase/migrations/002_grants.sql),
   [`supabase/migrations/003_meal_plan.sql`](supabase/migrations/003_meal_plan.sql),
   [`supabase/migrations/004_week_meals.sql`](supabase/migrations/004_week_meals.sql),
   [`supabase/migrations/005_cook_day.sql`](supabase/migrations/005_cook_day.sql),
   [`supabase/migrations/006_servings_estimate.sql`](supabase/migrations/006_servings_estimate.sql),
   [`supabase/migrations/007_grocery.sql`](supabase/migrations/007_grocery.sql),
   [`supabase/migrations/008_macros.sql`](supabase/migrations/008_macros.sql) and
   [`supabase/migrations/009_tracker.sql`](supabase/migrations/009_tracker.sql).
4. Open **Authentication** → **Sign In / Providers** → **Email**, turn **off** "Confirm email", and save.
   *(Only the two of you will use the app. With this off, sign-up works straight away without a confirmation email.)*
5. Open **Authentication** → **URL Configuration** and set **Site URL** to
   `https://YOUR-NAME.github.io/meal-prep-app/`
6. Open **Project Settings** → **API Keys** (or click **Connect** at the top) and keep this tab open. You'll copy two values from it:
   - **Project URL**: looks like `https://abcdxyz.supabase.co`. The `abcdxyz` part is your **project ref**.
   - **Publishable key** (or **anon public** key). This key is safe to put in the app.

## 3. Claude API: reads captions into recipes

1. Go to **console.anthropic.com** and create an account. This is separate from a Claude chat subscription.
2. Open **Billing** and add credit. $5 is plenty to start.
3. Open **API Keys** → **Create Key**. Copy it right away, because it's only shown once.
4. Back in Supabase, open **Edge Functions** → **Secrets** and add:
   - Name: `ANTHROPIC_API_KEY`
   - Value: the key you just copied

The key stays on the server. It's never in the app or on your phones.

## 4. Connect GitHub to Supabase

1. In Supabase, click your profile picture → **Account preferences** → **Access Tokens** → **Generate new token**. Name it `github` and copy it.
2. In your GitHub repository, open **Settings** → **Secrets and variables** → **Actions**.
   - On the **Secrets** tab, click **New repository secret**:
     - `SUPABASE_ACCESS_TOKEN` = the token from step 1
   - On the **Variables** tab, click **New repository variable** for each of these:
     - `SUPABASE_PROJECT_REF` = your project ref (e.g. `abcdxyz`)
     - `VITE_SUPABASE_URL` = your Project URL
     - `VITE_SUPABASE_ANON_KEY` = your publishable / anon key
3. Still in **Settings**, open **Pages**. Under **Build and deployment** → **Source**, choose **GitHub Actions**.

## 5. Turn it on

In the repository's **Actions** tab:

1. Click **Deploy recipe reader** → **Run workflow**.
2. Click **Deploy app** → **Run workflow**.

When both show a green check, the app is live at `https://YOUR-NAME.github.io/meal-prep-app/`

After this, any change pushed to the code redeploys automatically.

## 6. Put it on your iPhones

1. Open the app's address in **Safari**. It has to be Safari.
2. Tap **Share** → **Add to Home Screen** → **Add**.
3. Open it from the home screen, create your account, and tap **Create household**.
4. Your wife does steps 1–3 on her phone, but taps **Join household** and enters the invite code.
   You'll find the code in **Settings**, and **Send invite** texts it to her.

## 7. Optional: "Save Meal Prep" in TikTok's Share menu

Follow the steps in the app under **Settings → Save from TikTok & Instagram**. The shortcut opens the app in Safari,
so sign in there once as well.

Without the shortcut, it's still quick: in TikTok tap **Share → Copy link**, open the app, tap **+**, then **Paste**.

---

## Costs

- **GitHub Pages and Supabase:** free. Supabase's free plan pauses a project after a week of no use; opening the app wakes it up.
- **Claude API:** each saved recipe costs roughly 1–4 cents. To make it cheaper, change `MODEL` in
  `supabase/functions/extract-recipe/index.ts` to `claude-haiku-5-5`. Extraction may be a little less careful.
- **Refusals:** if the AI declines to read a request, it automatically retries with a fallback model.

## What the app can't read

- **Recipes only spoken in the video:** if a recipe is never written down, the app saves the link, title and thumbnail, and you type the ingredients in.
- **Instagram:** it often hides most of a caption from automated reading. Paste the caption into the **Caption text** box.
