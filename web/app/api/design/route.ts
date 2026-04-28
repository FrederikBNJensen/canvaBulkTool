import { NextRequest, NextResponse } from 'next/server';
import { readAccessToken, canvaCreateDesign, clampDim, HttpError } from '@/lib/canva';

export const runtime = 'nodejs';

type Body = {
  assetId: string;
  width: number;
  height: number;
  title: string;
};

export async function POST(req: NextRequest) {
  try {
    const accessToken = readAccessToken(req);
    const body = (await req.json()) as Body;
    if (!body.assetId) {
      return NextResponse.json({ error: 'missing assetId' }, { status: 400 });
    }
    const design = await canvaCreateDesign({
      accessToken,
      assetId: body.assetId,
      width: clampDim(body.width),
      height: clampDim(body.height),
      title: body.title || 'design',
    });
    return NextResponse.json({
      designId: design.id,
      editUrl: design.urls.edit_url,
      viewUrl: design.urls.view_url,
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
