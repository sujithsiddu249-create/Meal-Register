# Meal Register

A private meal distribution register for Miyapur, Chandanagar, Patancheru, and Isnapur. Built with React, TypeScript, Vite, and Supabase Auth/Postgres. Administrators can invite team members and configure staff module/action access. Supabase Row Level Security enforces those permissions. The responsive interface includes an overview, entry form, searchable register, weekly/monthly reports with Excel/PDF export, dropdown management, and staff profiles.

## Start locally

1. Create `.env.local` from `.env.example` and add your Supabase project URL and publishable/legacy anon key.
2. Follow [Supabase setup](SUPABASE_SETUP.md): create the initial admin in the dashboard, turn off public sign-ups, review and apply the migrations in order, and deploy the `admin-invite` and `admin-team` Edge Functions before publishing the updated frontend.
3. Run `npm install` then `npm run dev`.

The app deliberately shows no sample totals or fake records. The frontend uses only the publishable/anon key; never add a service role or secret key to frontend config.

## GitHub Pages

The workflow in `.github/workflows/deploy.yml` builds using `/${repository-name}/`, the Vite base path for a repository site. In repository **Settings → Pages**, select **GitHub Actions** as the build and deployment source. Add Actions repository variables `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`; the publishable key is public configuration protected by RLS. Do not add service role keys.

The deployed URL is `https://OWNER.github.io/REPOSITORY/` (GitHub displays the final URL in **Settings → Pages**). Add that exact URL as a Supabase Auth redirect URL. The Pages site is publicly reachable even if the source repository is private. GitHub Free requires a public repository for GitHub Pages; make sure repository visibility is acceptable before enabling deployment. This project has not been published.

For database exports and restore notes see [SUPABASE_SETUP.md](SUPABASE_SETUP.md). Supabase Free does not include automatic database backups.
