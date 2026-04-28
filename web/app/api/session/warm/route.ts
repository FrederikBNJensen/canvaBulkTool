import { NextResponse } from 'next/server';
import { warmAccessToken, HttpError } from '@/lib/canva';

export const runtime = 'nodejs';

export async function POST() {
  try {
    const { accessToken, expiresAt } = await warmAccessToken();
    return NextResponse.json(
      { accessToken, expiresAt },
      { headers: { 'cache-control': 'no-store' } },
    );
  } catch (err) {
    if (err instanceof HttpError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    const msg = err instanceof Error ? err.message : 'unknown error';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
