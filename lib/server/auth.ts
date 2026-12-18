import type { NextRequest, NextResponse } from 'next/server';
import { NextResponse as ResponseClass } from 'next/server';
import { generateToken, sha256Hex } from './crypto';
import {
  ensureInitialized,
  readCollection,
  updateCollection,
  type StoredSession,
  type StoredUser,
} from './store';

export const COOKIE_NAME = 'mo_token';
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

type RateState = {
  __myhjLoginFailures?: Map<string, { count: number; firstAt: number; lockedUntil: number }>;
  __myhjIpLogins?: Map<string, number[]>;
};
const globalRate = globalThis as unknown as RateState;

function failureMap() {
  if (!globalRate.__myhjLoginFailures) globalRate.__myhjLoginFailures = new Map();
  return globalRate.__myhjLoginFailures;
}

function ipMap() {
  if (!globalRate.__myhjIpLogins) globalRate.__myhjIpLogins = new Map();
  return globalRate.__myhjIpLogins;
}

export function clientIp(request: NextRequest): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  return request.headers.get('x-real-ip')?.trim() || 'unknown';
}

export function isSameOrigin(request: NextRequest): boolean {
  const method = request.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true;
  const origin = request.headers.get('origin');
  if (!origin) return true;
  try {
    const originHost = new URL(origin).host.toLowerCase();
    const host = (request.headers.get('x-forwarded-host') || request.headers.get('host') || '').toLowerCase();
    return Boolean(host) && originHost === host;
  } catch {
    return false;
  }
}

export function cookieOptions() {
  const secure =
    process.env.FORCE_SECURE_COOKIE === 'true' || process.env.FORCE_SECURE_COOKIE === '1';
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    path: '/',
    secure,
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  };
}

export function clearCookieOptions() {
  const opts = cookieOptions();
  return { ...opts, maxAge: 0 };
}

export function jsonError(error: string, status: number, extra?: Record<string, unknown>) {
  return ResponseClass.json({ error, ...(extra || {}) }, { status });
}

export function allowIpLogin(ip: string): boolean {
  const map = ipMap();
  const now = Date.now();
  const windowStart = now - 60 * 1000;
  const timestamps = (map.get(ip) || []).filter((t) => t > windowStart);
  if (timestamps.length >= 20) {
    map.set(ip, timestamps);
    return false;
  }
  timestamps.push(now);
  map.set(ip, timestamps);
  return true;
}

export function isAccountLocked(username: string): boolean {
  const record = failureMap().get(username);
  if (!record) return false;
  if (record.lockedUntil > Date.now()) return true;
  if (record.lockedUntil > 0 && record.lockedUntil <= Date.now()) {
    failureMap().delete(username);
  }
  return false;
}

export function recordLoginFailure(username: string): void {
  const map = failureMap();
  const now = Date.now();
  const record = map.get(username);
  if (!record || now - record.firstAt > 10 * 60 * 1000) {
    map.set(username, { count: 1, firstAt: now, lockedUntil: 0 });
    return;
  }
  record.count += 1;
  if (record.count >= 5) {
    record.lockedUntil = now + 10 * 60 * 1000;
  }
  map.set(username, record);
}

export function clearLoginFailures(username: string): void {
  failureMap().delete(username);
}

export async function createSession(userId: string, userAgent: string): Promise<string> {
  const token = generateToken();
  const id = sha256Hex(token);
  const now = new Date();
  const session: StoredSession = {
    id,
    user_id: userId,
    expires_at: new Date(now.getTime() + SESSION_TTL_MS).toISOString(),
    created_at: now.toISOString(),
    user_agent: (userAgent || '').slice(0, 300),
  };
  await updateCollection<StoredSession, void>('sessions', (sessions) => {
    const iso = now.toISOString();
    for (let i = sessions.length - 1; i >= 0; i--) {
      if (sessions[i].expires_at <= iso) sessions.splice(i, 1);
    }
    sessions.push(session);
  });
  return token;
}

export async function destroySessionByToken(token: string | undefined): Promise<void> {
  if (!token) return;
  const id = sha256Hex(token);
  await updateCollection<StoredSession, void>('sessions', (sessions) => {
    const idx = sessions.findIndex((s) => s.id === id);
    if (idx >= 0) sessions.splice(idx, 1);
  });
}

export async function destroyUserSessions(userId: string, keepSessionId?: string): Promise<void> {
  await updateCollection<StoredSession, void>('sessions', (sessions) => {
    for (let i = sessions.length - 1; i >= 0; i--) {
      if (sessions[i].user_id === userId && sessions[i].id !== keepSessionId) {
        sessions.splice(i, 1);
      }
    }
  });
}

export interface AuthContext {
  user: StoredUser;
  session: StoredSession;
  token: string;
}

export async function authenticate(
  request: NextRequest,
  options: { allowPasswordChangeRequired?: boolean } = {}
): Promise<AuthContext | NextResponse> {
  await ensureInitialized();
  const token = request.cookies.get(COOKIE_NAME)?.value;
  if (!token) return jsonError('请先登录', 401);
  const sessionId = sha256Hex(token);
  const sessions = await readCollection<StoredSession>('sessions');
  const session = sessions.find((s) => s.id === sessionId);
  if (!session) return jsonError('登录状态已失效，请重新登录', 401);
  if (new Date(session.expires_at).getTime() <= Date.now()) {
    await destroySessionByToken(token);
    return jsonError('登录状态已过期，请重新登录', 401);
  }
  const users = await readCollection<StoredUser>('users');
  const user = users.find((u) => u.id === session.user_id);
  if (!user) return jsonError('账号不存在，请重新登录', 401);
  if (user.status !== 'active') {
    await destroyUserSessions(user.id);
    return jsonError('账号已被停用，请联系管理员', 403);
  }
  if (user.must_change_password && !options.allowPasswordChangeRequired) {
    return jsonError('首次登录请先修改初始密码', 403, { must_change_password: true });
  }
  return { user, session, token };
}

export function isAuthError(value: AuthContext | NextResponse): value is NextResponse {
  return value instanceof ResponseClass;
}
