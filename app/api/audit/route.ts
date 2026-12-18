import { NextResponse, type NextRequest } from 'next/server';
import { authenticate, isAuthError, jsonError } from '@/lib/server/auth';
import { readCollection, type StoredAudit } from '@/lib/server/store';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const auth = await authenticate(request);
  if (isAuthError(auth)) return auth;
  if (auth.user.role !== 'admin') return jsonError('无权查看审计日志', 403);

  const url = new URL(request.url);
  const page = Math.max(1, Number.parseInt(url.searchParams.get('page') || '1', 10) || 1);
  const pageSize = Math.min(
    100,
    Math.max(1, Number.parseInt(url.searchParams.get('pageSize') || '20', 10) || 20)
  );
  const action = (url.searchParams.get('action') || '').trim();

  const all = await readCollection<StoredAudit>('audit');
  const filtered = action ? all.filter((a) => a.action === action) : all;
  const sorted = [...filtered].sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
  const total = sorted.length;
  const start = (page - 1) * pageSize;
  return NextResponse.json({
    items: sorted.slice(start, start + pageSize),
    total,
    page,
    pageSize,
  });
}
