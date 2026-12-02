# Meal Register

A private, single-owner meal distribution register for Miyapur, Patancheru, and Ismailpur. Built with React, TypeScript, Vite, and Supabase Auth/Postgres. The responsive interface includes an overview, entry form, searchable register, weekly/monthly reports with Excel/PDF export, and dropdown management.

## Start locally

1. Create `.env.local` from `.env.example` and add your Supabase project URL and publishable/legacy anon key.
2. Follow [Supabase setup](SUPABASE_SETUP.md): create the owner in the dashboard, turn off public sign-ups, review and apply the owner-bound SQL migration.
3. Run `npm install` then `npm run dev`.

The app deliberately shows no sample totals or fake records. The frontend uses only the publishable/anon key; never add a service role or secret key to frontend config.

## GitHub Pages

The workflow in `.github/workflows/deploy.yml` builds using `/${repository-name}/`, the Vite base path for a repository site. In repository **Settings → Pages**, select **GitHub Actions** as the build and deployment source. Add Actions repository variables `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`; the publishable key is public configuration protected by RLS. Do not add service role keys.

The deployed URL is `https://OWNER.github.io/REPOSITORY/` (GitHub displays the final URL in **Settings → Pages**). Add that exact URL as a Supabase Auth redirect URL. The Pages site is publicly reachable even if the source repository is private. GitHub Free requires a public repository for GitHub Pages; make sure repository visibility is acceptable before enabling deployment. This project has not been published.

For database exports and restore notes see [SUPABASE_SETUP.md](SUPABASE_SETUP.md). Supabase Free does not include automatic database backups.
