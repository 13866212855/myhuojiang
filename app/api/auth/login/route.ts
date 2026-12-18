import { NextResponse, type NextRequest } from 'next/server';
import {
  allowIpLogin,
  clearLoginFailures,
  clientIp,
  COOKIE_NAME,
  cookieOptions,
  createSession,
  isAccountLocked,
  isSameOrigin,
  jsonError,
  recordLoginFailure,
} from '@/lib/server/auth';
import { verifyPassword } from '@/lib/server/crypto';
import { ensureInitialized, readCollection, updateCollection, type StoredUser } from '@/lib/server/store';
import { toPublicUser, writeAudit } from '@/lib/server/records';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return jsonError('非法的请求来源', 403);
  await ensureInitialized();
  const ip = clientIp(request);
  if (!allowIpLogin(ip)) {
    return jsonError('登录请求过于频繁，请稍后再试', 429);
  }

  let body: Record<string, unknown> | null = null;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    body = null;
  }
  const username = String(body?.username ?? '').trim().toLowerCase();
  const password = typeof body?.password === 'string' ? body.password : '';
  if (!username || !password) {
    return jsonError('用户名或密码不正确', 401);
  }
  if (isAccountLocked(username)) {
    return jsonError('登录失败次数过多，请 10 分钟后再试', 429);
  }

  const users = await readCollection<StoredUser>('users');
  const found = users.find((u) => u.username === username);
  const passwordOk = found ? verifyPassword(password, found.password_hash) : false;
  if (!found || !passwordOk) {
    recordLoginFailure(username);
    await writeAudit({
      actorUsername: username,
      action: 'auth.login_failed',
      targetType: 'user',
      targetId: found?.id || '',
      targetName: username,
      ip,
    });
    return jsonError('用户名或密码不正确', 401);
  }
  if (found.status !== 'active') {
    await writeAudit({
      actor: found,
      action: 'auth.login_disabled',
      targetType: 'user',
      targetId: found.id,
      targetName: found.username,
      ip,
    });
    return jsonError('账号已停用，请联系管理员', 403);
  }

  clearLoginFailures(username);
  const token = await createSession(found.id, request.headers.get('user-agent') || '');
  const now = new Date().toISOString();
  const updated = await updateCollection<StoredUser, StoredUser>('users', (list) => {
    const target = list.find((u) => u.id === found.id);
    if (target) {
      target.last_login_at = now;
      target.updated_at = now;
    }
    return target || found;
  });

  await writeAudit({
    actor: updated,
    action: 'auth.login',
    targetType: 'user',
    targetId: updated.id,
    targetName: updated.username,
    ip,
  });

  const response = NextResponse.json({
    user: toPublicUser(updated),
    must_change_password: updated.must_change_password,
  });
  response.cookies.set(COOKIE_NAME, token, cookieOptions());
  return response;
}

export async function GET() {
  return jsonError('请使用 POST 登录', 405);
}
