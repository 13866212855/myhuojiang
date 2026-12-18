import { NextResponse, type NextRequest } from 'next/server';
import { authenticate, clientIp, destroyUserSessions, isAuthError, isSameOrigin, jsonError } from '@/lib/server/auth';
import { generatePassword, hashPassword } from '@/lib/server/crypto';
import { updateCollection, type StoredUser } from '@/lib/server/store';
import { toPublicUser, writeAudit } from '@/lib/server/records';

export const dynamic = 'force-dynamic';

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, context: RouteContext) {
  if (!isSameOrigin(request)) return jsonError('非法的请求来源', 403);
  const auth = await authenticate(request);
  if (isAuthError(auth)) return auth;
  if (auth.user.role !== 'admin') return jsonError('无权访问成员管理', 403);
  const { id } = await context.params;

  const initialPassword = generatePassword(12);
  const now = new Date().toISOString();
  const updated = await updateCollection<StoredUser, StoredUser | null>('users', (list) => {
    const target = list.find((u) => u.id === id);
    if (!target) return null;
    target.password_hash = hashPassword(initialPassword);
    target.must_change_password = true;
    target.updated_at = now;
    return target;
  });
  if (!updated) return jsonError('成员不存在', 404);

  await destroyUserSessions(updated.id);
  await writeAudit({
    actor: auth.user,
    action: 'member.reset_password',
    targetType: 'user',
    targetId: updated.id,
    targetName: updated.username,
    detail: '已重置成员密码并失效其全部会话',
    ip: clientIp(request),
  });

  return NextResponse.json({
    user: toPublicUser(updated),
    initial_password: initialPassword,
  });
}
