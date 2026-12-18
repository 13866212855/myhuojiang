import { NextResponse, type NextRequest } from 'next/server';
import { authenticate, clientIp, destroyUserSessions, isAuthError, isSameOrigin, jsonError } from '@/lib/server/auth';
import {
  readCollection,
  updateCollection,
  type StoredRecord,
  type StoredUser,
} from '@/lib/server/store';
import {
  deleteRecordAssets,
  deleteUserAssets,
  toPublicUser,
  writeAudit,
} from '@/lib/server/records';

export const dynamic = 'force-dynamic';

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(request: NextRequest, context: RouteContext) {
  if (!isSameOrigin(request)) return jsonError('非法的请求来源', 403);
  const auth = await authenticate(request);
  if (isAuthError(auth)) return auth;
  if (auth.user.role !== 'admin') return jsonError('无权访问成员管理', 403);
  const { id } = await context.params;

  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonError('请求数据格式不正确', 400);
  }

  const usersBefore = await readCollection<StoredUser>('users');
  const targetBefore = usersBefore.find((u) => u.id === id);
  if (!targetBefore) return jsonError('成员不存在', 404);

  const nextDisplayName =
    body.display_name !== undefined ? String(body.display_name).trim() : targetBefore.display_name;
  const nextDepartment =
    body.department !== undefined ? String(body.department).trim() : targetBefore.department;
  const nextRole =
    body.role === 'admin' || body.role === 'member' ? (body.role as 'admin' | 'member') : targetBefore.role;
  const nextStatus =
    body.status === 'active' || body.status === 'disabled'
      ? (body.status as 'active' | 'disabled')
      : targetBefore.status;

  if (!nextDisplayName || nextDisplayName.length > 50) {
    return jsonError('姓名不能为空且不能超过 50 个字符', 400);
  }
  if (nextDepartment.length > 80) {
    return jsonError('部门不能超过 80 个字符', 400);
  }
  if (targetBefore.id === auth.user.id) {
    if (nextStatus === 'disabled') return jsonError('不能停用自己的账号', 400);
    if (nextRole !== auth.user.role) return jsonError('不能修改自己的角色', 400);
  }
  const activeAdmins = usersBefore.filter((u) => u.role === 'admin' && u.status === 'active');
  const targetIsActiveAdmin = targetBefore.role === 'admin' && targetBefore.status === 'active';
  const willStayActiveAdmin = nextRole === 'admin' && nextStatus === 'active';
  if (targetIsActiveAdmin && !willStayActiveAdmin && activeAdmins.length <= 1) {
    return jsonError('系统必须至少保留一名启用状态的管理员', 400);
  }

  const now = new Date().toISOString();
  const updated = await updateCollection<StoredUser, StoredUser | null>('users', (list) => {
    const target = list.find((u) => u.id === id);
    if (!target) return null;
    target.display_name = nextDisplayName;
    target.department = nextDepartment;
    target.role = nextRole;
    target.status = nextStatus;
    target.updated_at = now;
    return target;
  });
  if (!updated) return jsonError('成员不存在', 404);

  if (nextDisplayName !== targetBefore.display_name) {
    await updateCollection<StoredRecord, void>('records', (records) => {
      for (const record of records) {
        if (record.owner_id === updated.id) record.owner_name = updated.display_name;
      }
    });
  }
  if (nextStatus === 'disabled') {
    await destroyUserSessions(updated.id);
  }

  const action =
    targetBefore.status !== updated.status
      ? updated.status === 'disabled'
        ? 'member.disable'
        : 'member.enable'
      : 'member.update';
  await writeAudit({
    actor: auth.user,
    action,
    targetType: 'user',
    targetId: updated.id,
    targetName: updated.username,
    detail: `姓名=${updated.display_name}，部门=${updated.department}，角色=${updated.role}，状态=${updated.status}`,
    ip: clientIp(request),
  });

  const records = await readCollection<StoredRecord>('records');
  return NextResponse.json({ user: toPublicUser(updated, records) });
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  if (!isSameOrigin(request)) return jsonError('非法的请求来源', 403);
  const auth = await authenticate(request);
  if (isAuthError(auth)) return auth;
  if (auth.user.role !== 'admin') return jsonError('无权访问成员管理', 403);
  const { id } = await context.params;
  if (id === auth.user.id) return jsonError('不能删除自己的账号', 400);

  const users = await readCollection<StoredUser>('users');
  const target = users.find((u) => u.id === id);
  if (!target) return jsonError('成员不存在', 404);
  if (target.role === 'admin' && target.status === 'active') {
    const activeAdmins = users.filter((u) => u.role === 'admin' && u.status === 'active');
    if (activeAdmins.length <= 1) {
      return jsonError('系统必须至少保留一名启用状态的管理员', 400);
    }
  }

  const removedRecords = await updateCollection<StoredRecord, StoredRecord[]>('records', (records) => {
    const owned: StoredRecord[] = [];
    for (let i = records.length - 1; i >= 0; i--) {
      if (records[i].owner_id === id) {
        owned.push(...records.splice(i, 1));
      }
    }
    return owned;
  });
  for (const record of removedRecords) {
    await deleteRecordAssets(record);
  }
  await deleteUserAssets(id);
  await updateCollection<StoredUser, void>('users', (list) => {
    const idx = list.findIndex((u) => u.id === id);
    if (idx >= 0) list.splice(idx, 1);
  });
  await destroyUserSessions(id);

  await writeAudit({
    actor: auth.user,
    action: 'member.delete',
    targetType: 'user',
    targetId: target.id,
    targetName: target.username,
    detail: `删除成员 ${target.display_name} 及其 ${removedRecords.length} 条记录`,
    ip: clientIp(request),
  });

  return NextResponse.json({ ok: true, deleted_records: removedRecords.length });
}
