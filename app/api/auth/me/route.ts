import { NextResponse, type NextRequest } from 'next/server';
import { authenticate, clientIp, isAuthError, isSameOrigin, jsonError } from '@/lib/server/auth';
import { updateCollection, type StoredRecord, type StoredUser } from '@/lib/server/store';
import { toPublicUser, writeAudit } from '@/lib/server/records';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const auth = await authenticate(request, { allowPasswordChangeRequired: true });
  if (isAuthError(auth)) return auth;
  return NextResponse.json({
    user: toPublicUser(auth.user),
    must_change_password: auth.user.must_change_password,
  });
}

export async function PATCH(request: NextRequest) {
  if (!isSameOrigin(request)) return jsonError('非法的请求来源', 403);
  const auth = await authenticate(request);
  if (isAuthError(auth)) return auth;
  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonError('请求数据格式不正确', 400);
  }
  const displayName =
    body.display_name !== undefined ? String(body.display_name).trim() : auth.user.display_name;
  const department =
    body.department !== undefined ? String(body.department).trim() : auth.user.department;
  if (!displayName || displayName.length > 50) {
    return jsonError('姓名不能为空且不能超过 50 个字符', 400);
  }
  if (department.length > 80) {
    return jsonError('部门不能超过 80 个字符', 400);
  }
  const now = new Date().toISOString();
  const updated = await updateCollection<StoredUser, StoredUser>('users', (users) => {
    const target = users.find((u) => u.id === auth.user.id);
    if (!target) return auth.user;
    target.display_name = displayName;
    target.department = department;
    target.updated_at = now;
    return target;
  });
  await updateCollection<StoredRecord, void>('records', (records) => {
    for (const record of records) {
      if (record.owner_id === updated.id) {
        record.owner_name = updated.display_name;
      }
    }
  });
  await writeAudit({
    actor: updated,
    action: 'auth.profile_update',
    targetType: 'user',
    targetId: updated.id,
    targetName: updated.username,
    detail: `姓名=${displayName}，部门=${department}`,
    ip: clientIp(request),
  });
  return NextResponse.json({ user: toPublicUser(updated) });
}
