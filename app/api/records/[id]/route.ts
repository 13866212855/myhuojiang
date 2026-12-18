import { NextResponse, type NextRequest } from 'next/server';
import { authenticate, clientIp, isAuthError, isSameOrigin, jsonError } from '@/lib/server/auth';
import { parseRecordPayload, saveUploadedFile } from '@/lib/server/record-io';
import {
  deleteRecordAssets,
  normalizeIncomingRecord,
  normalizeOwnerFields,
  recordUploadDir,
  resolveStoredFile,
  writeAudit,
} from '@/lib/server/records';
import {
  readCollection,
  updateCollection,
  type StoredRecord,
  type StoredUser,
} from '@/lib/server/store';

export const dynamic = 'force-dynamic';

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, context: RouteContext) {
  const auth = await authenticate(request);
  if (isAuthError(auth)) return auth;
  const { id } = await context.params;
  const records = await readCollection<StoredRecord>('records');
  const record = records.find((r) => r.id === id);
  if (!record) return jsonError('记录不存在', 404);
  if (record.owner_id !== auth.user.id && auth.user.role !== 'admin') {
    return jsonError('记录不存在', 404);
  }
  const users = await readCollection<StoredUser>('users');
  return NextResponse.json({ record: normalizeOwnerFields(record, users) });
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  if (!isSameOrigin(request)) return jsonError('非法的请求来源', 403);
  const auth = await authenticate(request);
  if (isAuthError(auth)) return auth;
  const { id } = await context.params;

  let rawRecord: Record<string, unknown>;
  let fileBlobs: Map<string, File>;
  try {
    const payload = await parseRecordPayload(request);
    if (!payload.rawRecord || typeof payload.rawRecord !== 'object' || Array.isArray(payload.rawRecord)) {
      return jsonError('记录数据格式不正确', 400);
    }
    rawRecord = { ...(payload.rawRecord as Record<string, unknown>), id };
    fileBlobs = payload.fileBlobs;
  } catch (err) {
    return jsonError(err instanceof Error ? err.message : '请求数据格式不正确', 400);
  }

  const result = await updateCollection<
    StoredRecord,
    { error?: string; status?: number; record?: StoredRecord; missing?: boolean }
  >('records', async (records) => {
    const idx = records.findIndex((r) => r.id === id);
    if (idx < 0) return { missing: true };
    const existing = records[idx];
    if (existing.owner_id !== auth.user.id && auth.user.role !== 'admin') {
      return { missing: true };
    }
    const normalized = normalizeIncomingRecord(rawRecord, auth.user, existing);
    if ('error' in normalized) return { error: normalized.error, status: 400 };
    const record = normalized.record;
    record.id = existing.id;
    record.owner_id = existing.owner_id;
    record.owner_name = existing.owner_name;
    record.owner_username = existing.owner_username;
    record.is_legacy = existing.is_legacy;
    record.createdAt = existing.createdAt;

    const fs = await import('node:fs/promises');
    const savedFiles: string[] = [];
    const oldFilesById = new Map(existing.files.map((f) => [f.id, f]));
    try {
      for (const [fileId, blob] of fileBlobs.entries()) {
        const fileMeta = record.files.find((f) => f.id === fileId);
        if (!fileMeta) continue;
        const oldFile = oldFilesById.get(fileId);
        const saved = await saveUploadedFile({
          ownerId: record.owner_id,
          recordId: record.id,
          fileId,
          blob,
          originalName: fileMeta.name || blob.name || '',
        });
        savedFiles.push(saved.storedName);
        if (oldFile?.storedName && oldFile.storedName !== saved.storedName) {
          const oldPath = resolveStoredFile({ ...existing, files: [oldFile] }, oldFile);
          if (oldPath) await fs.unlink(oldPath).catch(() => undefined);
        }
        fileMeta.hasServerFile = true;
        fileMeta.storedName = saved.storedName;
        fileMeta.size = saved.size;
        fileMeta.mimeType = saved.mimeType;
        fileMeta.status = 'valid';
        fileMeta.lastCheckedAt = new Date().toISOString();
        fileMeta.statusMessage = '文件已保存到服务器，登录后可跨设备访问';
      }
    } catch (err) {
      try {
        const dir = recordUploadDir(record.owner_id, record.id);
        for (const storedName of savedFiles) {
          await fs.unlink(`${dir}/${storedName}`).catch(() => undefined);
        }
      } catch {
        // 忽略
      }
      return { error: err instanceof Error ? err.message : '文件保存失败', status: 400 };
    }

    const newFileIds = new Set(record.files.map((f) => f.id));
    for (const oldFile of existing.files) {
      if (newFileIds.has(oldFile.id)) continue;
      const oldPath = resolveStoredFile(existing, oldFile);
      if (oldPath) await fs.unlink(oldPath).catch(() => undefined);
    }

    records[idx] = record;
    return { record };
  });

  if (result.missing) return jsonError('记录不存在', 404);
  if (result.error || !result.record) {
    return jsonError(result.error || '保存失败', result.status || 400);
  }

  await writeAudit({
    actor: auth.user,
    action: 'record.update',
    targetType: 'record',
    targetId: result.record.id,
    targetName: result.record.title,
    detail: `附件数=${result.record.files.length}`,
    ip: clientIp(request),
  });

  return NextResponse.json({ record: result.record });
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  if (!isSameOrigin(request)) return jsonError('非法的请求来源', 403);
  const auth = await authenticate(request);
  if (isAuthError(auth)) return auth;
  const { id } = await context.params;

  const removed = await updateCollection<StoredRecord, StoredRecord | null>('records', (records) => {
    const idx = records.findIndex((r) => r.id === id);
    if (idx < 0) return null;
    const target = records[idx];
    if (target.owner_id !== auth.user.id && auth.user.role !== 'admin') return null;
    records.splice(idx, 1);
    return target;
  });
  if (!removed) return jsonError('记录不存在', 404);

  await deleteRecordAssets(removed);
  await writeAudit({
    actor: auth.user,
    action: 'record.delete',
    targetType: 'record',
    targetId: removed.id,
    targetName: removed.title,
    ip: clientIp(request),
  });
  return NextResponse.json({ ok: true });
}
