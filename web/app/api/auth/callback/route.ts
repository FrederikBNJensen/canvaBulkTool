import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/session';
import { exchangeCode, appUrl } from '@/lib/canva';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const error = url.searchParams.get('error');

  const session = await getSession();
  const expectedState = session.oauthState;
  const verifier = session.pkceVerifier;

  if (error) {
    return errorPage(`Canva returned an error: ${error}`);
  }
  if (!code || !state || !verifier || state !== expectedState) {
    return errorPage('Invalid OAuth callback (missing code or state mismatch).');
  }

  try {
    const tokens = await exchangeCode(code, verifier);
    session.refreshToken = tokens.refresh_token;
    session.expiresAt = tokens.expires_at;
    session.pkceVerifier = undefined;
    session.oauthState = undefined;
    await session.save();
  } catch (err) {
    return errorPage(err instanceof Error ? err.message : 'token exchange failed');
  }

  return NextResponse.redirect(appUrl());
}

function errorPage(message: string) {
  return new NextResponse(
    `<!doctype html><meta charset="utf-8"><title>Auth failed</title><div style="font-family:system-ui;max-width:540px;margin:80px auto">
      <h1>Authorization failed</h1>
      <p>${escapeHtml(message)}</p>
      <p><a href="/">Return home</a></p>
    </div>`,
    { status: 400, headers: { 'content-type': 'text/html; charset=utf-8' } },
  );
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
