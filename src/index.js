#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import pLimit from 'p-limit';
import { getAccessToken } from './auth.js';
import { uploadAsset, pollUpload, createDesign } from './canva.js';
import { discoverImages } from './images.js';
import { writeWorkbook } from './excel.js';

function parseArgs(argv) {
  const args = { folder: null, out: null, concurrency: 2 };
  const rest = argv.slice(2);
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (a === '--help' || a === '-h') {
      args.help = true;
    } else if (a === '--out') {
      args.out = rest[++i];
    } else if (a === '--concurrency') {
      args.concurrency = Number(rest[++i]);
    } else if (!args.folder) {
      args.folder = a;
    } else {
      throw new Error(`Unexpected argument: ${a}`);
    }
  }
  return args;
}

function printHelp() {
  console.log(`Usage: canva-tool <folder> [--out <xlsx>] [--concurrency <n>]

Uploads every image in <folder> to your Canva account, creating one design
per image, and writes an Excel sheet with direct edit links.

Options:
  --out <xlsx>        Output path (default: <folder>_canva-links.xlsx next to folder).
  --concurrency <n>   Parallel uploads (default 2; max 5 to stay under rate limits).
  -h, --help          Show this help.

First run opens a browser for one-time Canva authorization. Tokens persist in
~/.canva-tool/tokens.json and refresh silently afterwards.
`);
}

function defaultOutPath(folderPath) {
  const abs = path.resolve(folderPath);
  const parent = path.dirname(abs);
  const name = path.basename(abs);
  return path.join(parent, `${name}_canva-links.xlsx`);
}

async function main() {
  const args = parseArgs(process.argv);
  if (args.help || !args.folder) {
    printHelp();
    process.exit(args.help ? 0 : 1);
  }

  const folderPath = path.resolve(args.folder);
  const outPath = args.out ? path.resolve(args.out) : defaultOutPath(folderPath);
  const concurrency = Math.max(1, Math.min(5, args.concurrency || 2));

  console.log(`Scanning ${folderPath}...`);
  const images = await discoverImages(folderPath);
  if (images.length === 0) {
    console.error('No supported images found (jpg, jpeg, png, gif, webp, svg, heic).');
    process.exit(1);
  }
  console.log(`Found ${images.length} image(s). Concurrency: ${concurrency}.`);

  const accessToken = await getAccessToken();

  const limit = pLimit(concurrency);
  const rows = new Array(images.length);
  let done = 0;

  await Promise.all(
    images.map((img, idx) =>
      limit(async () => {
        const label = `[${idx + 1}/${images.length}] ${img.filename}`;
        try {
          if (img.skip) {
            rows[idx] = makeFailureRow(img, img.skip);
            console.log(`${label} → skipped: ${img.skip}`);
            return;
          }
          rows[idx] = await processImage(accessToken, img, label);
        } catch (err) {
          rows[idx] = makeFailureRow(img, err.message);
          console.log(`${label} → failed: ${err.message}`);
        } finally {
          done += 1;
          process.stdout.write(`  (${done}/${images.length} done)\n`);
        }
      }),
    ),
  );

  await writeWorkbook(rows, outPath);
  const succeeded = rows.filter((r) => r.status === 'ok').length;
  const failed = rows.length - succeeded;
  console.log(`\nWrote ${outPath}`);
  console.log(`${succeeded} succeeded, ${failed} failed.`);
}

async function processImage(accessToken, img, label) {
  const bytes = await fs.readFile(img.filePath);
  const baseName = path.parse(img.filename).name;

  const job = await uploadAsset({ accessToken, bytes, name: baseName });
  const asset = await pollUpload({ accessToken, jobId: job.id });
  console.log(`${label} → uploaded asset ${asset.id}`);

  const design = await createDesign({
    accessToken,
    assetId: asset.id,
    width: img.width,
    height: img.height,
    title: baseName,
  });
  console.log(`${label} → design ${design.id} ✓`);

  return {
    filename: img.filename,
    status: 'ok',
    editUrl: design.urls?.edit_url ?? '',
    viewUrl: design.urls?.view_url ?? '',
    designId: design.id,
    assetId: asset.id,
    width: img.width,
    height: img.height,
    uploadedAt: new Date().toISOString(),
    error: '',
  };
}

function makeFailureRow(img, errMessage) {
  return {
    filename: img.filename,
    status: 'failed',
    editUrl: '',
    viewUrl: '',
    designId: '',
    assetId: '',
    width: img.width ?? '',
    height: img.height ?? '',
    uploadedAt: new Date().toISOString(),
    error: errMessage,
  };
}

main().catch((err) => {
  console.error(`\nFatal: ${err.message}`);
  process.exit(1);
});
