# Meridian Gray CRM

The team's internal CRM. It runs as the Cloudflare Worker `meridian-gray-crm-staging`
(https://meridian-gray-crm-staging.work-meridiangray.workers.dev/) with data in Supabase.

Code recovered on 14 Dec 2026 from the live Worker (deployed 9 Dec), because no repository held it.
The recovered copy is commit e965abe; everything after that is new work.

## What's here

- `src/worker.mjs`: the Worker. Serves the screens, `/api/config`, website quote intake
  (`/api/quote`), automation webhooks (`/api/events`, `/api/brief`) and team access (`/api/team/*`).
- `public/`: the screens. `app.mjs` is the main app; `gst.mjs`, `reports.mjs`, `importer.mjs`,
  `reminders.mjs` and `team.mjs` are the newer modules.
- `migrations/`: database changes, numbered, to run in the Supabase SQL editor.
- `test/`: `npm test` loads every screen in jsdom against an in-memory database, and runs the
  migrations in Postgres (PGlite).

## Putting a new version live

1. Run any new file in `migrations/` in the Supabase SQL editor (each is safe to run twice).
2. In Supabase Auth → URL configuration, add the CRM address to the redirect URLs, so invite and
   password-reset emails open the CRM.
3. Push to the `recovered-staging-crm` branch. Cloudflare Workers Builds is connected to this repo
   (since 14 Dec 2026) and runs `npx wrangler deploy` on every push to that branch.

The screens check whether the database has migration 001 and hide the GST, TDS and team fields
until it does, so deploying the Worker before the migration does not break anything.

## Secrets (set with `wrangler secret put`, never committed)

`SUPABASE_SERVICE_ROLE_KEY`, `INTAKE_TOKEN`, `AUTOMATION_TOKEN`. Plain vars: `SUPABASE_URL`,
`SUPABASE_PUBLISHABLE_KEY`.
