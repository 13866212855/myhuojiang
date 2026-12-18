import { NextResponse, type NextRequest } from 'next/server';
import {
  authenticate,
  clearCookieOptions,
  clientIp,
  COOKIE_NAME,
  destroyUserSessions,
  isAuthError,
  isSameOrigin,
  jsonError,
} from '@/lib/server/auth';
import { writeAudit } from '@/lib/server/records';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return jsonError('非法的请求来源', 403);
  const auth = await authenticate(request, { allowPasswordChangeRequired: true });
  if (isAuthError(auth)) return auth;
  await destroyUserSessions(auth.user.id);
  await writeAudit({
    actor: auth.user,
    action: 'auth.logout_all',
    targetType: 'user',
    targetId: auth.user.id,
    targetName: auth.user.username,
    ip: clientIp(request),
  });
  const response = NextResponse.json({ ok: true });
  response.cookies.set(COOKIE_NAME, '', clearCookieOptions());
  return response;
}
