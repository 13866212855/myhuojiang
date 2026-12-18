import { NextResponse, type NextRequest } from 'next/server';
import {
  clearCookieOptions,
  clientIp,
  COOKIE_NAME,
  destroySessionByToken,
  isSameOrigin,
  jsonError,
} from '@/lib/server/auth';
import { ensureInitialized, readCollection, type StoredUser } from '@/lib/server/store';
import { writeAudit } from '@/lib/server/records';
import { sha256Hex } from '@/lib/server/crypto';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return jsonError('非法的请求来源', 403);
  await ensureInitialized();
  const token = request.cookies.get(COOKIE_NAME)?.value;
  if (token) {
    const sessions = await readCollection<{ id: string; user_id: string }>('sessions');
    const session = sessions.find((s) => s.id === sha256Hex(token));
    if (session) {
      const users = await readCollection<StoredUser>('users');
      const user = users.find((u) => u.id === session.user_id);
      await writeAudit({
        actor: user,
        action: 'auth.logout',
        targetType: 'user',
        targetId: user?.id || session.user_id,
        targetName: user?.username || '',
        ip: clientIp(request),
      });
    }
    await destroySessionByToken(token);
  }
  const response = NextResponse.json({ ok: true });
  response.cookies.set(COOKIE_NAME, '', clearCookieOptions());
  return response;
}
