import { cookies } from 'next/headers';
import { getIronSession, SessionOptions } from 'iron-session';

export type SessionData = {
  pkceVerifier?: string;
  oauthState?: string;
  refreshToken?: string;
  expiresAt?: number;
};

const password = process.env.SESSION_PASSWORD;

export const sessionOptions: SessionOptions = {
  password: password ?? 'dev-only-fallback-please-set-SESSION_PASSWORD-32+chars-XXXXXX',
  cookieName: 'canva_tool_session',
  cookieOptions: {
    secure: process.env.NODE_ENV === 'production',
    httpOnly: true,
    sameSite: 'lax',
    maxAge: 60 * 60 * 24 * 30,
  },
};

export async function getSession() {
  if (!password) {
    console.warn('SESSION_PASSWORD not set; using insecure fallback. Sessions will not survive deploys.');
  }
  return getIronSession<SessionData>(await cookies(), sessionOptions);
}

export function isAuthed(s: SessionData): boolean {
  return Boolean(s.refreshToken && s.expiresAt);
}
