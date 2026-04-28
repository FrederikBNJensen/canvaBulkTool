import { NextRequest, NextResponse } from 'next/server';
import { readAccessToken, canvaUploadAsset, HttpError } from '@/lib/canva';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  try {
    const accessToken = readAccessToken(req);
    const form = await req.formData();
    const file = form.get('file');
    const name = String(form.get('name') ?? 'image');

    if (!(file instanceof Blob)) {
      return NextResponse.json({ error: 'missing file' }, { status: 400 });
    }
    const bytes = Buffer.from(await file.arrayBuffer());
    const job = await canvaUploadAsset({ accessToken, bytes, name });
    return NextResponse.json({ jobId: job.id, status: job.status });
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
