import fs from 'node:fs/promises';
import { NextResponse, type NextRequest } from 'next/server';
import { authenticate, isAuthError, jsonError } from '@/lib/server/auth';
import { guessMimeType, resolveStoredFile } from '@/lib/server/records';
import { readCollection, type StoredRecord } from '@/lib/server/store';

export const dynamic = 'force-dynamic';

type RouteContext = { params: Promise<{ id: string; fileId: string }> };

export async function GET(request: NextRequest, context: RouteContext) {
  const auth = await authenticate(request);
  if (isAuthError(auth)) return auth;
  const { id, fileId } = await context.params;

  const records = await readCollection<StoredRecord>('records');
  const record = records.find((r) => r.id === id);
  if (!record) return jsonError('文件不存在', 404);
  if (record.owner_id !== auth.user.id && auth.user.role !== 'admin') {
    return jsonError('文件不存在', 404);
  }
  const file = record.files.find((f) => f.id === fileId);
  if (!file || !file.hasServerFile) return jsonError('文件不存在', 404);
  const target = resolveStoredFile(record, file);
  if (!target) return jsonError('文件不存在', 404);

  let buffer: Buffer;
  try {
    buffer = await fs.readFile(target);
  } catch {
    return jsonError('文件不存在或已被清理', 404);
  }

  const mime = file.mimeType || guessMimeType(file.name);
  const encodedName = encodeURIComponent(file.name || 'file');
  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      'Content-Type': mime,
      'Content-Length': String(buffer.length),
      'Content-Disposition': `inline; filename*=UTF-8''${encodedName}`,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-store',
    },
  });
}
