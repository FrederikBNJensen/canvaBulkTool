import { NextRequest, NextResponse } from 'next/server';
import { readAccessToken, canvaGetUploadJob, HttpError } from '@/lib/canva';

export const runtime = 'nodejs';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ jobId: string }> },
) {
  const { jobId } = await params;
  try {
    const accessToken = readAccessToken(req);
    const job = await canvaGetUploadJob({ accessToken, jobId });
    return NextResponse.json({
      status: job.status,
      asset: job.asset ?? null,
      error: job.error ?? null,
    });
  } catch (err) {
    return errorResponse(err);
  }
}

function errorResponse(err: unknown) {
  if (err instanceof HttpError) {
    return NextResponse.json({ error: err.message }, { status: err.status });
  }
  const msg = err instanceof Error ? err.message : 'unknown error';
  return NextResponse.json({ error: msg }, { status: 500 });
}
