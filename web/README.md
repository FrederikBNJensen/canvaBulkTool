# canva-tool web

A small Next.js page that does the same thing as the CLI in `../src/`: pick a folder of images, upload them all to Canva, get back an Excel with one direct edit link per image. Designed to deploy on Vercel.

## Local dev

```bash
cd web
npm install
cp .env.local.example .env.local
# fill in CANVA_CLIENT_ID, CANVA_CLIENT_SECRET, NEXT_PUBLIC_APP_URL=http://localhost:3000,
# and SESSION_PASSWORD (run: openssl rand -base64 48)
npm run dev
```

Open http://localhost:3000.

## Canva integration setup

In your Canva integration at https://www.canva.com/developers/integrations/connect-api:

1. **Redirect URLs:** add both
   - `http://localhost:3000/api/auth/callback` (dev)
   - `https://<your-app>.vercel.app/api/auth/callback` (prod)
2. **Scopes:** `asset:read`, `asset:write`, `design:meta:read`, `design:content:write`.

The same client ID + secret work for both environments.

## Deploy to Vercel

1. Push this repo to GitHub.
2. In Vercel, import the project and set the **Root Directory** to `web/`.
3. Set environment variables (Project → Settings → Environment Variables):
   - `CANVA_CLIENT_ID`
   - `CANVA_CLIENT_SECRET`
   - `NEXT_PUBLIC_APP_URL` — the deploy URL, e.g. `https://canva-tool.vercel.app`
   - `SESSION_PASSWORD` — `openssl rand -base64 48`
4. Deploy. Update Canva's redirect URL list to include your Vercel URL.

## How it works

The browser orchestrates per-image processing across three small API routes so each request stays under Vercel's 10 s Hobby-tier function limit:

1. `POST /api/upload` — sends one image as multipart form-data, returns a Canva upload `jobId`.
2. `GET /api/upload/[jobId]` — polled by the browser every 1.5 s until Canva reports `success`.
3. `POST /api/design` — creates a custom-sized design from the asset, returns `edit_url`.

Tokens live in an encrypted cookie via `iron-session`, so no database is needed.

## Caveats

- **Image size cap is ~4 MB** because of Vercel's request-body limit. Files larger than that are skipped client-side. (The CLI in `../src/` handles up to 50 MB.)
- **Edit URLs work for 30 days** and only for the Canva account that ran the upload.
- **Function timeout 10 s on Hobby tier.** Each individual upload/poll/design call fits well under that — the browser does the orchestration.
- The folder picker uses `webkitdirectory`. Works in Chrome, Edge, Safari, Firefox; subfolders are flattened.
