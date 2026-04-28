import fs from 'node:fs/promises';
import path from 'node:path';
import { imageSize } from 'image-size';
import { config } from './config.js';

const ACCEPTED_EXTENSIONS = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.gif',
  '.webp',
  '.svg',
  '.heic',
]);

export async function discoverImages(folderPath) {
  const stat = await fs.stat(folderPath).catch(() => null);
  if (!stat || !stat.isDirectory()) {
    throw new Error(`Not a directory: ${folderPath}`);
  }

  const entries = await fs.readdir(folderPath, { withFileTypes: true });
  const files = entries
    .filter((e) => e.isFile() && ACCEPTED_EXTENSIONS.has(path.extname(e.name).toLowerCase()))
    .map((e) => path.join(folderPath, e.name))
    .sort();

  const results = [];
  for (const filePath of files) {
    const fileStat = await fs.stat(filePath);
    const filename = path.basename(filePath);

    if (fileStat.size > config.maxImageBytes) {
      results.push({
        filePath,
        filename,
        bytes: fileStat.size,
        skip: `file too large (${(fileStat.size / 1024 / 1024).toFixed(1)} MB > 50 MB)`,
      });
      continue;
    }

    let width, height;
    try {
      const buf = await fs.readFile(filePath);
      const dims = imageSize(buf);
      width = clampDim(dims.width);
      height = clampDim(dims.height);
    } catch (err) {
      results.push({
        filePath,
        filename,
        bytes: fileStat.size,
        skip: `could not read dimensions: ${err.message}`,
      });
      continue;
    }

    results.push({ filePath, filename, bytes: fileStat.size, width, height });
  }

  return results;
}

function clampDim(value) {
  if (!Number.isFinite(value)) return config.minDimension;
  return Math.min(config.maxDimension, Math.max(config.minDimension, Math.round(value)));
}
