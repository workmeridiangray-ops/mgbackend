# Meridian Gray CRM (staging)

Code recovered on 14 Dec 2026 from the live Worker `meridian-gray-crm-staging`
(deployed 9 Dec), because no repository held it.

- `src/worker.mjs`: the Worker, taken from Cloudflare.
- `public/`: the screens (index.html, app.mjs, workspace.mjs, blocks.mjs,
  dbview.mjs, focus.mjs, style.css), copied byte for byte from the live site and
  checked against SHA-256 hashes taken in the browser.
- Data lives in Supabase (tables `crm_*`, RPCs `crm_accept_quote`,
  `crm_ingest_event`, `crm_today_brief`). The SQL migrations are not in here yet.

Nothing here has been redeployed.
