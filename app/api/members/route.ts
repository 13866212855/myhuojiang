import { NextResponse, type NextRequest } from 'next/server';
import { authenticate, clientIp, isAuthError, isSameOrigin, jsonError } from '@/lib/server/auth';
import { generateId, generatePassword, hashPassword } from '@/lib/server/crypto';
import {
  readCollection,
  updateCollection,
  type StoredRecord,
  type StoredUser,
} from '@/lib/server/store';
import { toPublicUser, writeAudit } from '@/lib/server/records';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const auth = await authenticate(request);
  if (isAuthError(auth)) return auth;
  if (auth.user.role !== 'admin') return jsonError('无权访问成员管理', 403);

  const url = new URL(request.url);
  const role = url.searchParams.get('role') || '';
  const status = url.searchParams.get('status') || '';
  const q = (url.searchParams.get('q') || '').trim().toLowerCase();
  const page = Math.max(1, Number.parseInt(url.searchParams.get('page') || '1', 10) || 1);
  const pageSize = Math.min(
    100,
    Math.max(1, Number.parseInt(url.searchParams.get('pageSize') || '10', 10) || 10)
  );

  const users = await readCollection<StoredUser>('users');
  const records = await readCollection<StoredRecord>('records');

  const filtered = users
    .filter((u) => (role ? u.role === role : true))
    .filter((u) => (status ? u.status === status : true))
    .filter((u) => {
      if (!q) return true;
      return (
        u.username.toLowerCase().includes(q) ||
        u.display_name.toLowerCase().includes(q) ||
        u.department.toLowerCase().includes(q)
      );
    })
    .sort((a, b) => (a.created_at < b.created_at ? 1 : -1));

  const total = filtered.length;
  const start = (page - 1) * pageSize;
  const items = filtered.slice(start, start + pageSize).map((u) => toPublicUser(u, records));

  return NextResponse.json({ items, total, page, pageSize });
}

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return jsonError('非法的请求来源', 403);
  const auth = await authenticate(request);
  if (isAuthError(auth)) return auth;
  if (auth.user.role !== 'admin') return jsonError('无权访问成员管理', 403);

  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonError('请求数据格式不正确', 400);
  }
  const username = String(body.username ?? '').trim().toLowerCase();
  const displayName = String(body.display_name ?? '').trim();
  const department = String(body.department ?? '').trim();
  const role = body.role === 'admin' ? 'admin' : 'member';

  if (!/^[a-z0-9_]{3,32}$/.test(username)) {
    return jsonError('登录名需为 3–32 位小写字母、数字或下划线', 400);
  }
  if (!displayName || displayName.length > 50) {
    return jsonError('请填写姓名（不超过 50 字）', 400);
  }
  if (department.length > 80) {
    return jsonError('部门不能超过 80 个字符', 400);
  }

  const initialPassword = generatePassword(12);
  const now = new Date().toISOString();
  const result = await updateCollection<StoredUser, { error?: string; user?: StoredUser }>(
    'users',
    (users) => {
      if (users.some((u) => u.username === username)) {
        return { error: '该登录名已存在' };
      }
      const user: StoredUser = {
        id: generateId('u'),
        username,
        display_name: displayName,
        department,
        role,
        status: 'active',
        password_hash: hashPassword(initialPassword),
        must_change_password: true,
        last_login_at: null,
        created_at: now,
        updated_at: now,
      };
      users.push(user);
      return { user };
    }
  );
  if (result.error || !result.user) {
    return jsonError(result.error || '创建失败', 409);
  }

  await writeAudit({
    actor: auth.user,
    action: 'member.create',
    targetType: 'user',
    targetId: result.user.id,
    targetName: result.user.username,
    detail: `姓名=${displayName}，部门=${department}，角色=${role}`,
    ip: clientIp(request),
  });

  return NextResponse.json({
    user: toPublicUser(result.user),
    initial_password: initialPassword,
  });
}
