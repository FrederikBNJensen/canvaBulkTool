'use client';

import { useRef, useState } from 'react';

type RowState = {
  filename: string;
  bytes: number;
  width?: number;
  height?: number;
  status: 'pending' | 'uploading' | 'creating' | 'ok' | 'failed';
  editUrl?: string;
  viewUrl?: string;
  designId?: string;
  assetId?: string;
  uploadedAt?: string;
  error?: string;
};

const ACCEPTED = /\.(jpe?g|png|gif|webp|svg|heic)$/i;
const MAX_BYTES = 4 * 1024 * 1024; // Vercel function body cap, conservative
const CONCURRENCY = 2;

export default function Uploader() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState<RowState[]>([]);
  const [running, setRunning] = useState(false);
  const [done, setDone] = useState(false);

  const onPick = () => inputRef.current?.click();

  const onFiles = async (filesList: FileList | null) => {
    if (!filesList) return;
    const files = Array.from(filesList).filter((f) => ACCEPTED.test(f.name));
    if (!files.length) return;

    setDone(false);
    setRunning(true);

    const initial: RowState[] = files.map((f) => ({
      filename: f.name,
      bytes: f.size,
      status: 'pending',
    }));
    setRows(initial);

    let accessToken: string;
    try {
      const warmRes = await fetch('/api/session/warm', { method: 'POST' });
      const warmJson = await warmRes.json();
      if (!warmRes.ok) {
        if (warmRes.status === 401) {
          window.location.href = '/api/auth/start';
          return;
        }
        throw new Error(warmJson.error || `warm failed (${warmRes.status})`);
      }
      accessToken = warmJson.accessToken;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'session warm failed';
      setRows(initial.map((r) => ({ ...r, status: 'failed', error: msg })));
      setRunning(false);
      setDone(true);
      return;
    }

    const updates = new Array<RowState>(files.length);
    for (let i = 0; i < initial.length; i++) updates[i] = initial[i];

    const update = (idx: number, patch: Partial<RowState>) => {
      updates[idx] = { ...updates[idx], ...patch };
      setRows([...updates]);
    };

    const queue = files.map((f, idx) => ({ f, idx }));
    const workers = Array.from({ length: Math.min(CONCURRENCY, queue.length) }, async () => {
      while (queue.length) {
        const next = queue.shift();
        if (!next) return;
        await processOne(next.f, next.idx, accessToken, update);
      }
    });
    await Promise.all(workers);

    setRunning(false);
    setDone(true);
  };

  const downloadXlsx = async () => {
    const res = await fetch('/api/xlsx', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ rows }),
    });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'canva-links.xlsx';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const reset = () => {
    setRows([]);
    setDone(false);
  };

  if (!rows.length) {
    return (
      <div className="flex flex-col items-center gap-4">
        <button
          onClick={onPick}
          className="rounded-full bg-neutral-900 px-8 py-3 text-base font-medium text-white shadow-sm hover:bg-neutral-800 active:bg-neutral-700"
        >
          Add folder
        </button>
        <p className="text-xs text-neutral-500">
          Pick a folder of images. Files larger than 4 MB will be skipped.
        </p>
        <input
          ref={inputRef}
          type="file"
          multiple
          // @ts-expect-error non-standard but widely supported
          webkitdirectory=""
          directory=""
          className="hidden"
          onChange={(e) => onFiles(e.target.files)}
        />
      </div>
    );
  }

  const succeeded = rows.filter((r) => r.status === 'ok').length;
  const failed = rows.filter((r) => r.status === 'failed').length;

  return (
    <div className="w-full max-w-3xl py-12">
      <div className="mb-6 flex items-baseline justify-between">
        <h1 className="text-lg font-medium">Canva uploads</h1>
        <p className="text-sm text-neutral-500">
          {running ? 'Working…' : `${succeeded} ok · ${failed} failed`}
        </p>
      </div>

      <ul className="divide-y divide-neutral-200 rounded-md border border-neutral-200 bg-white">
        {rows.map((r, i) => (
          <li key={i} className="flex items-center justify-between px-4 py-2 text-sm">
            <span className="truncate pr-4">{r.filename}</span>
            <StatusBadge row={r} />
          </li>
        ))}
      </ul>

      {done && (
        <div className="mt-6 flex justify-center gap-3">
          <button
            onClick={downloadXlsx}
            className="rounded-full bg-neutral-900 px-6 py-2 text-sm font-medium text-white hover:bg-neutral-800"
          >
            Download Excel
          </button>
          <button
            onClick={reset}
            className="rounded-full border border-neutral-300 bg-white px-6 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50"
          >
            Start over
          </button>
        </div>
      )}
    </div>
  );
}

function StatusBadge({ row }: { row: RowState }) {
  if (row.status === 'ok') {
    return (
      <a
        href={row.editUrl}
        target="_blank"
        rel="noreferrer"
        className="text-emerald-700 underline-offset-2 hover:underline"
      >
        Open
      </a>
    );
  }
  if (row.status === 'failed') {
    return <span className="text-red-600" title={row.error}>Failed</span>;
  }
  if (row.status === 'pending') return <span className="text-neutral-400">Waiting</span>;
  return <span className="text-neutral-700">{row.status}…</span>;
}

async function processOne(
  file: File,
  idx: number,
  accessToken: string,
  update: (idx: number, patch: Partial<RowState>) => void,
) {
  if (file.size > MAX_BYTES) {
    update(idx, {
      status: 'failed',
      error: `file too large (${(file.size / 1024 / 1024).toFixed(1)} MB > 4 MB)`,
    });
    return;
  }

  let width: number | undefined;
  let height: number | undefined;
  try {
    const dims = await readImageDimensions(file);
    width = dims.width;
    height = dims.height;
  } catch (err) {
    update(idx, {
      status: 'failed',
      error: err instanceof Error ? err.message : 'could not read image dimensions',
    });
    return;
  }
  update(idx, { width, height, status: 'uploading' });

  try {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('name', file.name.replace(/\.[^.]+$/, ''));
    const upRes = await fetch('/api/upload', {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
      body: fd,
    });
    const upJson = await upRes.json();
    if (!upRes.ok) throw new Error(upJson.error || `upload failed (${upRes.status})`);

    const asset = await pollUntilReady(upJson.jobId, accessToken);
    update(idx, { status: 'creating', assetId: asset.id });

    const designRes = await fetch('/api/design', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        assetId: asset.id,
        width,
        height,
        title: file.name.replace(/\.[^.]+$/, ''),
      }),
    });
    const designJson = await designRes.json();
    if (!designRes.ok) throw new Error(designJson.error || `design failed (${designRes.status})`);

    update(idx, {
      status: 'ok',
      designId: designJson.designId,
      editUrl: designJson.editUrl,
      viewUrl: designJson.viewUrl,
      uploadedAt: new Date().toISOString(),
    });
  } catch (err) {
    update(idx, {
      status: 'failed',
      error: err instanceof Error ? err.message : 'unknown error',
    });
  }
}

async function pollUntilReady(jobId: string, accessToken: string) {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    const res = await fetch(`/api/upload/${jobId}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error || `poll failed (${res.status})`);
    if (json.status === 'success' && json.asset) return json.asset as { id: string };
    if (json.status === 'failed') {
      throw new Error(json.error?.message || 'upload failed');
    }
    await sleep(1500);
  }
  throw new Error('upload did not finish in time');
}

function sleep(ms: number) {
  return new Promise<void>((r) => setTimeout(r, ms));
}

function readImageDimensions(file: File): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve({ width: img.naturalWidth, height: img.naturalHeight });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('could not load image to read dimensions'));
    };
    img.src = url;
  });
}
