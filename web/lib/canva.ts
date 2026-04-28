import { getSession } from './session';

const API_BASE = 'https://api.canva.com/rest/v1';
const REFRESH_LEEWAY_MS = 60_000;

export const SCOPES = ['asset:read', 'asset:write', 'design:meta:read', 'design:content:write'];

export function clientCreds() {
  const id = process.env.CANVA_CLIENT_ID;
  const secret = process.env.CANVA_CLIENT_SECRET;
  if (!id || !secret) {
    throw new Error('CANVA_CLIENT_ID / CANVA_CLIENT_SECRET not set');
  }
  return { id, secret };
}

export function appUrl() {
  const url = process.env.NEXT_PUBLIC_APP_URL;
  if (!url) throw new Error('NEXT_PUBLIC_APP_URL not set');
  return url.replace(/\/$/, '');
}

export function redirectUri() {
  return `${appUrl()}/api/auth/callback`;
}

export async function exchangeCode(code: string, codeVerifier: string) {
  return tokenRequest({
    grant_type: 'authorization_code',
    code,
    code_verifier: codeVerifier,
    redirect_uri: redirectUri(),
  });
}

export async function refreshAccessToken(refreshToken: string) {
  return tokenRequest({
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
  });
}

async function tokenRequest(params: Record<string, string>) {
  const { id, secret } = clientCreds();
  const basic = Buffer.from(`${id}:${secret}`).toString('base64');
  const res = await fetch(`${API_BASE}/oauth/token`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basic}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams(params).toString(),
    cache: 'no-store',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(`Canva token request failed: ${res.status} ${JSON.stringify(data)}`);
  }
  return {
    access_token: data.access_token as string,
    refresh_token: data.refresh_token as string,
    expires_at: Date.now() + ((data.expires_in ?? 3600) as number) * 1000,
  };
}

/**
 * Refresh the access token using the cookie's refresh_token.
 * Saves the new refresh_token + expiresAt back to the session
 * and returns the access_token so the browser can hold it in memory.
 */
export async function warmAccessToken(): Promise<{ accessToken: string; expiresAt: number }> {
  const session = await getSession();
  if (!session.refreshToken) {
    throw new HttpError(401, 'Not authenticated');
  }
  const fresh = await refreshAccessToken(session.refreshToken);
  session.refreshToken = fresh.refresh_token;
  session.expiresAt = fresh.expires_at;
  await session.save();
  return { accessToken: fresh.access_token, expiresAt: fresh.expires_at };
}

/**
 * Read the Canva access token from the Authorization header on incoming requests.
 */
export function readAccessToken(req: Request): string {
  const header = req.headers.get('authorization') ?? '';
  const match = header.match(/^Bearer (.+)$/);
  if (!match) throw new HttpError(401, 'Missing Authorization header');
  return match[1];
}

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function canvaUploadAsset({
  accessToken,
  bytes,
  name,
}: {
  accessToken: string;
  bytes: Buffer;
  name: string;
}) {
  const safeName = name.slice(0, 50);
  const metadata = JSON.stringify({
    name_base64: Buffer.from(safeName, 'utf8').toString('base64'),
  });
  const res = await fetch(`${API_BASE}/asset-uploads`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/octet-stream',
      'Asset-Upload-Metadata': metadata,
    },
    body: bytes as unknown as BodyInit,
    cache: 'no-store',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new HttpError(res.status, JSON.stringify(data));
  if (!data.job?.id) throw new Error(`upload response missing job.id: ${JSON.stringify(data)}`);
  return data.job as { id: string; status: string };
}

export async function canvaGetUploadJob({
  accessToken,
  jobId,
}: {
  accessToken: string;
  jobId: string;
}) {
  const res = await fetch(`${API_BASE}/asset-uploads/${jobId}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: 'no-store',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new HttpError(res.status, JSON.stringify(data));
  return data.job as {
    id: string;
    status: 'in_progress' | 'success' | 'failed';
    asset?: { id: string; type: string; name: string };
    error?: { code: string; message: string };
  };
}

export async function canvaCreateDesign({
  accessToken,
  assetId,
  width,
  height,
  title,
}: {
  accessToken: string;
  assetId: string;
  width: number;
  height: number;
  title: string;
}) {
  const body = {
    design_type: { type: 'custom', width, height },
    asset_id: assetId,
    title: title.slice(0, 50),
  };
  const res = await fetch(`${API_BASE}/designs`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    cache: 'no-store',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new HttpError(res.status, JSON.stringify(data));
  return data.design as {
    id: string;
    title: string;
    urls: { edit_url: string; view_url: string };
  };
}

export function clampDim(value: number, min = 40, max = 8000): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, Math.round(value)));
}

