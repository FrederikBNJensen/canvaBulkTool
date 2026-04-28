import { NextResponse } from 'next/server';
import crypto from 'node:crypto';
import { getSession } from '@/lib/session';
import { clientCreds, redirectUri, SCOPES } from '@/lib/canva';

export const runtime = 'nodejs';

function base64url(buf: Buffer) {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function GET() {
  const { id } = clientCreds();

  const verifier = base64url(crypto.randomBytes(64));
  const challenge = base64url(crypto.createHash('sha256').update(verifier).digest());
  const state = base64url(crypto.randomBytes(16));

  const session = await getSession();
  session.pkceVerifier = verifier;
  session.oauthState = state;
  await session.save();

  const url = new URL('https://www.canva.com/api/oauth/authorize');
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('client_id', id);
  url.searchParams.set('redirect_uri', redirectUri());
  url.searchParams.set('scope', SCOPES.join(' '));
  url.searchParams.set('code_challenge', challenge);
  url.searchParams.set('code_challenge_method', 'S256');
  url.searchParams.set('state', state);

  return NextResponse.redirect(url.toString());
}
