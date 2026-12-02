# Supabase setup

No Supabase project changes were made. Apply these steps manually when ready.

## 1. Create the one owner account

In Supabase Dashboard, open **Authentication → Users → Add user → Create new user**. Enter the owner's email and a strong password. Confirm the email there if your project requires it. Do not enable public sign-ups. In **Authentication → Providers → Email**, turn off **Allow new users to sign up** after creating the account. Keep email/password sign-in enabled. Record the user's UUID from the Users table.

## 2. Review and apply the migration

Open `supabase/migrations/202612020001_meal_register.sql` and replace every `OWNER_AUTH_USER_UUID` with the owner's UUID. Review the constraints and policies. Then open **SQL Editor** in the Supabase Dashboard, paste the complete edited migration, and run it. This migration creates the two normalized user-data tables, indexes, constraints, triggers, and RLS policies. It does not seed menu options or example entries.

The owner UUID is checked in every policy and each row also has a matching `owner_id`; signing in as another authenticated account will not grant access. The area constraint only accepts Miyapur, Patancheru, or Ismailpur. RLS is enabled on both tables.

`meal_entries` references menu choices by IDs (composite owner-scoped foreign keys) and also stores `food_name` and `curry_name` snapshots. The UI saves the selected label snapshot with each entry. Renaming or deactivating an option therefore does not rewrite historical entry labels. Deactivated choices disappear from new entry forms. Foreign keys use `ON DELETE RESTRICT`, so options referenced by entries cannot be permanently deleted.

## 3. Connect local development

Copy `.env.example` to `.env.local`. Fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` with the project URL and the **publishable key** (or legacy `anon` key) from **Project Settings → API**. These are public browser configuration. RLS is the security boundary. Never use a `service_role` or secret key here, in GitHub Actions, or in any `VITE_` variable. `.env.local` is gitignored.

Install and start locally with `npm install` and `npm run dev`. Sign in using the manually-created owner account. Add initial food and accompaniment options from Dropdown settings. The app never includes a public sign-up page.

## 4. Auth redirect URLs

In **Authentication → URL Configuration**, set the local Site URL to `http://localhost:5173` while developing and add it to Redirect URLs. Before deploying, add the exact Pages URL, including repository path, as an allowed redirect URL. A project Pages URL normally has this form: `https://OWNER.github.io/REPOSITORY/`. Use the actual URL shown by GitHub Pages. Keep localhost and production URLs in the allowlist. GitHub Pages is a public website: anyone can load the frontend, even when its source repository is private. The app's data remains protected by Supabase Auth and RLS.

## Manual backup / export

Supabase Free does not provide automatic database backups. Periodically open **Table Editor**, export `meal_entries` and `meal_options` as CSV, and save both files together in a dated folder in a private, backed-up location. Keep `meal_entries` snapshots and IDs intact. For a fuller restore backup, use Supabase CLI `db dump` with your database connection string and store the resulting dump securely; never put that connection string in this frontend repository. Verify that exports open and contain recent rows after each backup.
