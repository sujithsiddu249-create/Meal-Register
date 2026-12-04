# Supabase setup

Supabase changes are applied separately from publishing the frontend. Use this guide to keep the project setup reproducible.

## 1. Create the one owner account

In Supabase Dashboard, open **Authentication → Users → Add user → Create new user**. Enter the owner's email and a strong password. Confirm the email there if your project requires it. Do not enable public sign-ups. In **Authentication → Providers → Email**, turn off **Allow new users to sign up** after creating the account. Keep email/password sign-in enabled. Record the user's UUID from the Users table.

## 2. Review and apply the migration

Open `supabase/migrations/202612020001_meal_register.sql` and replace every `OWNER_AUTH_USER_UUID` with the owner's UUID. Review the constraints and policies. Then open **SQL Editor** in the Supabase Dashboard, paste the complete edited migration, and run it. This migration creates the two normalized user-data tables, indexes, constraints, triggers, and RLS policies. It does not seed menu options or example entries.

The initial migration is single-owner. After applying it, use the multi-user upgrade below to preserve the existing owner as administrator and safely add staff accounts.

`meal_entries` references menu choices by IDs (composite owner-scoped foreign keys) and also stores `food_name` and `curry_name` snapshots. The UI saves the selected label snapshot with each entry. Renaming or deactivating an option therefore does not rewrite historical entry labels. Deactivated choices disappear from new entry forms. Foreign keys use `ON DELETE RESTRICT`, so options referenced by entries cannot be permanently deleted.

## 3. Connect local development

Copy `.env.example` to `.env.local`. Fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` with the project URL and the **publishable key** (or legacy `anon` key) from **Project Settings → API**. These are public browser configuration. RLS is the security boundary. Never use a `service_role` or secret key here, in GitHub Actions, or in any `VITE_` variable. `.env.local` is gitignored.

Install and start locally with `npm install` and `npm run dev`. Sign in using the manually-created owner account. Add initial food and accompaniment options from Dropdown settings. The app never includes a public sign-up page.

## 4. Auth redirect URLs

In **Authentication → URL Configuration**, set the local Site URL to `http://localhost:5173` while developing and add it to Redirect URLs. Before deploying, add the exact Pages URL, including repository path, as an allowed redirect URL. A project Pages URL normally has this form: `https://OWNER.github.io/REPOSITORY/`. Use the actual URL shown by GitHub Pages. Keep localhost and production URLs in the allowlist. GitHub Pages is a public website: anyone can load the frontend, even when its source repository is private. The app's data remains protected by Supabase Auth and RLS.

## 5. Enable administrator-managed staff access

The original owner is seeded as an administrator. Administrators can invite staff or other administrators. Staff receive a limited default permission profile that an administrator can customize. Admins retain full access. Public sign-ups stay disabled.

1. Confirm the owner UUID in `supabase/migrations/202612020001_meal_register.sql` matches the existing admin account. Review `supabase/migrations/202612020002_multi_user_access.sql`; it seeds that account as admin, keeps existing `owner_id` values and entry history intact, and changes RLS to allow registered members of this one register.
2. Apply `supabase/migrations/202612020002_multi_user_access.sql` if it has not already been applied. Do not rerun the original migration. It adds `meal_register_users`, helper functions, and member/admin RLS policies.
3. Apply `supabase/migrations/202612030001_staff_permissions.sql` in Supabase **SQL Editor**. This adds staff profile labels, active/disabled state, module/action permissions, and RLS policies that enforce those permissions for entry and option data. It preserves Auth users, meal entries, and dropdown options.
4. Apply `supabase/migrations/202612040001_areas_and_plate_counts.sql`. It changes `Ismailpur` entries to `Isnapur`, adds the four-area constraint, renames old `plates` to `distributed_plates`, and adds total/balance counts. Old records have unknown totals and display `—` for total and balance; no historical totals are guessed. New records calculate balance as total minus distributed.
5. Apply `supabase/migrations/202612040002_service_role_membership_grants.sql`. It grants the trusted `service_role` access to membership rows for the Edge Functions; it does not grant browser roles additional access. If you already ran the equivalent `GRANT` statements manually, applying this file is safe and repeatable.
6. Install the Supabase CLI, sign in, and link this project (`znqhjkplkzhzywcjubmf`). You may set the invitation redirect URL (the Edge Function defaults to this project's GitHub Pages URL) and deploy both Edge Functions:

   ```sh
   supabase login
   supabase link --project-ref znqhjkplkzhzywcjubmf
   supabase secrets set SITE_URL=https://sujithsiddu249-create.github.io/Meal-Register/
   supabase functions deploy admin-invite
   supabase functions deploy admin-team
   ```

   The function uses Supabase's server-provided `SUPABASE_SERVICE_ROLE_KEY` only inside the Edge Function runtime. Never add it to GitHub variables, `.env.local`, or frontend code. If the invite popup reports that `SUPABASE_SERVICE_ROLE_KEY` is missing, add the project's server-side service-role key in **Supabase → Edge Functions → Secrets**. Do not share that value or place it in this repository. Keep the Pages URL in the Supabase Auth redirect allowlist.
7. Publish the updated website. Sign in as an administrator and open **Staff accounts & access**. Add a profile using the person's name, email, and access level. A new Auth user receives an invitation; an existing Auth account is linked to the register. Expand a staff profile to edit modules/actions, disable access, or delete the staff Auth account. Admin profiles always have full access. Deleting a staff account removes that login and membership, but does not delete meal records.

The database does not accept membership changes from browser clients. RLS enforces staff module/action permissions for entries and options. Both Edge Functions verify the caller's live Auth session and administrator role before using the service role. The service role is used only inside Edge Function runtime and must never be exposed in the browser.

## Manual backup / export

Supabase Free does not provide automatic database backups. Periodically open **Table Editor**, export `meal_entries` and `meal_options` as CSV, and save both files together in a dated folder in a private, backed-up location. Keep `meal_entries` snapshots and IDs intact. For a fuller restore backup, use Supabase CLI `db dump` with your database connection string and store the resulting dump securely; never put that connection string in this frontend repository. Verify that exports open and contain recent rows after each backup.
