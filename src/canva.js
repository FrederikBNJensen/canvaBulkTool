import axios from 'axios';
import { config } from './config.js';

const MAX_RETRIES = 3;
const POLL_INTERVAL_MS = 1500;
const POLL_TIMEOUT_MS = 60_000;

export async function uploadAsset({ accessToken, bytes, name }) {
  const safeName = truncate(name, 50);
  const metadata = JSON.stringify({ name_base64: Buffer.from(safeName, 'utf8').toString('base64') });

  const res = await requestWithRetry(() =>
    axios.post(`${config.apiBase}/asset-uploads`, bytes, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/octet-stream',
        'Asset-Upload-Metadata': metadata,
      },
      maxBodyLength: Infinity,
      maxContentLength: Infinity,
    }),
  );

  if (!res.data?.job?.id) {
    throw new Error(`upload response missing job.id; got: ${JSON.stringify(res.data)}`);
  }
  return res.data.job;
}

export async function pollUpload({ accessToken, jobId }) {
  const deadline = Date.now() + POLL_TIMEOUT_MS;

  while (Date.now() < deadline) {
    const res = await requestWithRetry(() =>
      axios.get(`${config.apiBase}/asset-uploads/${jobId}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      }),
    );
    const job = res.data?.job;
    if (!job) {
      throw new Error(`poll response missing job; got: ${JSON.stringify(res.data)}`);
    }
    if (job.status === 'success') {
      if (!job.asset?.id) {
        throw new Error(`poll succeeded but asset missing; got: ${JSON.stringify(res.data)}`);
      }
      return job.asset;
    }
    if (job.status === 'failed') {
      const err = job.error?.message || 'upload failed';
      throw new Error(err);
    }
    await sleep(POLL_INTERVAL_MS);
  }

  throw new Error(`upload did not finish within ${POLL_TIMEOUT_MS / 1000}s`);
}

export async function createDesign({ accessToken, assetId, width, height, title }) {
  const body = {
    design_type: { type: 'custom', width, height },
    asset_id: assetId,
    title: truncate(title, 50),
  };

  const res = await requestWithRetry(() =>
    axios.post(`${config.apiBase}/designs`, body, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
    }),
  );

  return res.data.design;
}

async function requestWithRetry(fn) {
  let attempt = 0;
  while (true) {
    try {
      return await fn();
    } catch (err) {
      const status = err.response?.status;
      const retriable = status === 429 || (status >= 500 && status < 600);
      if (!retriable || attempt >= MAX_RETRIES) {
        throw enrich(err);
      }
      const retryAfterHeader = err.response?.headers?.['retry-after'];
      const retryAfterMs = retryAfterHeader ? Number(retryAfterHeader) * 1000 : null;
      const backoffMs = retryAfterMs || Math.min(8000, 1000 * 2 ** attempt);
      await sleep(backoffMs);
      attempt += 1;
    }
  }
}

function enrich(err) {
  const status = err.response?.status;
  const data = err.response?.data;
  const detail = data ? (typeof data === 'string' ? data : JSON.stringify(data)) : err.message;
  return new Error(`Canva API ${status ?? 'error'}: ${detail}`);
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function truncate(s, n) {
  if (typeof s !== 'string') return '';
  return s.length <= n ? s : s.slice(0, n);
}
