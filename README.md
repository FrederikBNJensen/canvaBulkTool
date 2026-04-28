# canva-tool

Bulk-upload a folder of images to your Canva account and get back an Excel sheet of direct edit links — one row per image, click the link, you land in the Canva editor on a canvas sized to that image.

## How it works

For each image in the folder, the tool:
1. Uploads the image as an asset to your Canva library.
2. Creates a new custom-sized design containing that asset (width × height matching the image).
3. Records the design's `edit_url`.

When all images are processed, it writes an `.xlsx` file with clickable links.

## One-time Canva integration setup

The Canva Connect API needs an "integration" registered to your account. This is free and takes a couple of minutes.

1. Go to https://www.canva.com/developers/integrations/connect-api and click **Create an integration**.
2. Pick a name (e.g., "My bulk upload tool"). It can be private — you don't need to publish it.
3. In the integration's settings:
   - **Redirect URLs:** add `http://127.0.0.1:8765/callback` exactly.
   - **Scopes:** enable `asset:read`, `asset:write`, `design:meta:read`, and `design:content:write`.
4. Copy the **Client ID** and **Client secret** from the integration page.
5. In this project folder, copy `.env.example` to `.env` and paste them in:
   ```
   CANVA_CLIENT_ID=...
   CANVA_CLIENT_SECRET=...
   ```

## Install

```bash
npm install
```

Requires Node.js 20 or newer.

## Usage

```bash
node src/index.js /path/to/images
```

Optional flags:

```
--out <path.xlsx>     Override output file (default: <folder>_canva-links.xlsx next to the folder).
--concurrency <n>     Parallel uploads (default 2; capped at 5 to stay under rate limits).
```

The first run opens a browser tab where you authorize the integration on your Canva account. Tokens are saved to `~/.canva-tool/tokens.json` and refreshed silently on later runs.

Console output looks like:
```
Found 47 image(s). Concurrency: 2.
[1/47] sunset.jpg → uploaded asset Msd... 
[1/47] sunset.jpg → design DAFx... ✓
...
Wrote /path/to/images_canva-links.xlsx
46 succeeded, 1 failed.
```

The Excel file has columns: Filename, Status, Edit URL, View URL, Design ID, Asset ID, Width, Height, Uploaded At, Error.

## Caveats — read these

- **Edit links are valid for 30 days.** After that the URL stops working. (The designs themselves stay in your Canva account; you can find them in your Canva dashboard.)
- **Edit links only open for the same Canva account that ran the upload.** Sharing the xlsx with someone else won't let them edit.
- **Image cap: 50 MB per file.** Larger files are skipped (and logged as failed in the sheet).
- **Canvas dimensions are clamped to 40–8000 px** on each side, since that's Canva's allowed range. Original image bytes are uploaded unchanged; only the design canvas is clamped.
- **Rate limits.** Canva allows 30 uploads/min and 20 design creations/min per user. The default `--concurrency 2` keeps things comfortably under that. The tool also retries on `429` with the `Retry-After` header.

## Supported formats

`.jpg`, `.jpeg`, `.png`, `.gif`, `.webp`, `.svg`, `.heic`. Subfolders are not scanned — drop everything into the top level.

## Files in this project

```
src/
  index.js       CLI entrypoint, orchestration
  config.js      env vars and constants
  auth.js        OAuth PKCE flow + token persistence
  canva.js       upload/poll/createDesign API wrappers with retry
  images.js      folder scan, dimension probing
  excel.js       xlsx writer with hyperlink cells
```
