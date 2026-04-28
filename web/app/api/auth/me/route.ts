import { NextResponse } from 'next/server';
import { getSession, isAuthed } from '@/lib/session';

export const runtime = 'nodejs';

export async function GET() {
  const session = await getSession();
  return NextResponse.json({ authed: isAuthed(session) });
}
