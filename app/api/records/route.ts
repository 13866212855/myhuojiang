import { NextResponse, type NextRequest } from 'next/server';
import { authenticate, clientIp, isAuthError, isSameOrigin, jsonError } from '@/lib/server/auth';
import { generateId } from '@/lib/server/crypto';
import { parseRecordPayload, saveUploadedFile } from '@/lib/server/record-io';
import {
  getOverallStatus,
  normalizeIncomingRecord,
  normalizeOwnerFields,
  recordUploadDir,
  writeAudit,
} from '@/lib/server/records';
import {
  readCollection,
  updateCollection,
  type StoredRecord,
  type StoredUser,
} from '@/lib/server/store';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const auth = await authenticate(request);
  if (isAuthError(auth)) return auth;
  const url = new URL(request.url);
  const scope = url.searchParams.get('scope') === 'all' ? 'all' : 'mine';
  if (scope === 'all' && auth.user.role !== 'admin') {
    return jsonError('无权查看全站记录', 403);
  }
  const q = (url.searchParams.get('q') || '').trim().toLowerCase();
  const category = url.searchParams.get('category') || '';
  const year = url.searchParams.get('year') || '';
  const awardLevel = url.searchParams.get('awardLevel') || '';
  const status = url.searchParams.get('status') || '';
  const ownerId = url.searchParams.get('owner_id') || '';
  const page = Math.max(1, Number.parseInt(url.searchParams.get('page') || '1', 10) || 1);
  const pageSize = Math.min(
    1000,
    Math.max(1, Number.parseInt(url.searchParams.get('pageSize') || '50', 10) || 50)
  );

  const records = await readCollection<StoredRecord>('records');
  const users = await readCollection<StoredUser>('users');

  const filtered = records
    .filter((r) => (scope === 'all' ? true : r.owner_id === auth.user.id))
    .filter((r) => (ownerId && scope === 'all' ? r.owner_id === ownerId : true))
    .filter((r) => (category ? r.category === category : true))
    .filter((r) => (awardLevel ? r.awardLevel === awardLevel : true))
    .filter((r) => (year ? (r.awardDate || '').slice(0, 4) === year : true))
    .filter((r) => (status ? getOverallStatus(r) === status : true))
    .filter((r) => {
      if (!q) return true;
      const haystack = [
        r.title,
        r.category,
        r.awardLevel,
        r.issuer,
        r.notes,
        (r.tags || []).join(' '),
        (r.files || []).map((f) => `${f.name} ${f.path}`).join(' '),
        r.owner_name || '',
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    })
    .map((r) => normalizeOwnerFields(r, users))
    .sort((a, b) => {
      const at = a.updatedAt || a.createdAt || '';
      const bt = b.updatedAt || b.createdAt || '';
      return at < bt ? 1 : -1;
    });

  const total = filtered.length;
  const start = (page - 1) * pageSize;
  const items = filtered.slice(start, start + pageSize);
  return NextResponse.json({ items, total, page, pageSize });
}

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return jsonError('非法的请求来源', 403);
  const auth = await authenticate(request);
  if (isAuthError(auth)) return auth;

  let rawRecord: unknown;
  let fileBlobs: Map<string, File>;
  try {
    const payload = await parseRecordPayload(request);
    rawRecord = payload.rawRecord;
    fileBlobs = payload.fileBlobs;
  } catch (err) {
    return jsonError(err instanceof Error ? err.message : '请求数据格式不正确', 400);
  }

  const normalized = normalizeIncomingRecord(rawRecord, auth.user);
  if ('error' in normalized) return jsonError(normalized.error, 400);

  const created = await updateCollection<
    StoredRecord,
    { error?: string; status?: number; record?: StoredRecord }
  >('records', async (records) => {
    let record = normalized.record;
    const existing = records.find((r) => r.id === record.id);
    if (existing) {
      if (existing.owner_id === auth.user.id) {
        return { error: '该记录已存在，请使用更新操作', status: 409 };
      }
      record = { ...record, id: generateId('award') };
    }

    const savedFiles: string[] = [];
    try {
      for (const [fileId, blob] of fileBlobs.entries()) {
        const fileMeta = record.files.find((f) => f.id === fileId);
        if (!fileMeta) continue;
        const saved = await saveUploadedFile({
          ownerId: auth.user.id,
          recordId: record.id,
          fileId,
          blob,
          originalName: fileMeta.name || blob.name || '',
        });
        savedFiles.push(saved.storedName);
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
        const fs = await import('node:fs/promises');
        const dir = recordUploadDir(auth.user.id, record.id);
        for (const storedName of savedFiles) {
          await fs.unlink(`${dir}/${storedName}`).catch(() => undefined);
        }
      } catch {
        // 忽略清理失败
      }
      return {
        error: err instanceof Error ? err.message : '文件保存失败',
        status: 400,
      };
    }

    record = {
      ...record,
      owner_id: auth.user.id,
      owner_name: auth.user.display_name,
      owner_username: auth.user.username,
    };
    records.push(record);
    return { record };
  });

  if (created.error || !created.record) {
    return jsonError(created.error || '保存失败', created.status || 400);
  }

  await writeAudit({
    actor: auth.user,
    action: 'record.create',
    targetType: 'record',
    targetId: created.record.id,
    targetName: created.record.title,
    detail: `类型=${created.record.category}，附件数=${created.record.files.length}`,
    ip: clientIp(request),
  });

  return NextResponse.json({ record: created.record });
}
