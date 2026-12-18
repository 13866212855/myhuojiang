import { NextResponse, type NextRequest } from 'next/server';
import {
  authenticate,
  clientIp,
  destroyUserSessions,
  isAuthError,
  isSameOrigin,
  jsonError,
} from '@/lib/server/auth';
import { hashPassword, validatePasswordPolicy, verifyPassword } from '@/lib/server/crypto';
import { updateCollection, type StoredUser } from '@/lib/server/store';
import { toPublicUser, writeAudit } from '@/lib/server/records';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return jsonError('非法的请求来源', 403);
  const auth = await authenticate(request, { allowPasswordChangeRequired: true });
  if (isAuthError(auth)) return auth;

  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonError('请求数据格式不正确', 400);
  }
  const oldPassword = typeof body.old_password === 'string' ? body.old_password : '';
  const newPassword = typeof body.new_password === 'string' ? body.new_password : '';
  if (!verifyPassword(oldPassword, auth.user.password_hash)) {
    return jsonError('当前密码不正确', 400);
  }
  const policyError = validatePasswordPolicy(newPassword);
  if (policyError) return jsonError(policyError, 400);
  if (oldPassword === newPassword) {
    return jsonError('新密码不能与当前密码相同', 400);
  }

  const now = new Date().toISOString();
  const updated = await updateCollection<StoredUser, StoredUser>('users', (users) => {
    const target = users.find((u) => u.id === auth.user.id);
    if (!target) return auth.user;
    target.password_hash = hashPassword(newPassword);
    target.must_change_password = false;
    target.updated_at = now;
    return target;
  });
  await destroyUserSessions(updated.id, auth.session.id);
  await writeAudit({
    actor: updated,
    action: 'auth.password_change',
    targetType: 'user',
    targetId: updated.id,
    targetName: updated.username,
    ip: clientIp(request),
  });
  return NextResponse.json({ ok: true, user: toPublicUser(updated) });
}
