import path from 'node:path';
import type { AwardRecord, AttachedFile, FileValidityStatus, PublicUser } from '@/lib/types';
import { generateId } from './crypto';
import {
  ensureInitialized,
  getUploadRoot,
  readCollection,
  updateCollection,
  type StoredAudit,
  type StoredRecord,
  type StoredUser,
} from './store';

export const ALLOWED_UPLOAD_EXTENSIONS = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.gif',
  '.bmp',
  '.pdf',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
  '.ppt',
  '.pptx',
  '.txt',
  '.md',
  '.csv',
  '.zip',
]);

export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
const SAFE_ID_RE = /^[A-Za-z0-9_-]{1,80}$/;

export function isSafeId(value: string): boolean {
  return SAFE_ID_RE.test(value);
}

export function getExtension(filename: string): string {
  const ext = path.extname(filename || '').toLowerCase();
  return ALLOWED_UPLOAD_EXTENSIONS.has(ext) ? ext : '';
}

export function guessMimeType(filename: string): string {
  const ext = path.extname(filename || '').toLowerCase();
  const map: Record<string, string> = {
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
    '.bmp': 'image/bmp',
    '.pdf': 'application/pdf',
    '.txt': 'text/plain; charset=utf-8',
    '.md': 'text/plain; charset=utf-8',
    '.csv': 'text/csv; charset=utf-8',
    '.zip': 'application/zip',
    '.doc': 'application/msword',
    '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    '.xls': 'application/vnd.ms-excel',
    '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    '.ppt': 'application/vnd.ms-powerpoint',
    '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  };
  return map[ext] || 'application/octet-stream';
}

export function recordUploadDir(ownerId: string, recordId: string): string {
  if (!isSafeId(ownerId) || !isSafeId(recordId)) {
    throw new Error('非法的目录标识');
  }
  const root = getUploadRoot();
  const dir = path.resolve(root, ownerId, recordId);
  const rootWithSep = root.endsWith(path.sep) ? root : root + path.sep;
  if (!dir.startsWith(rootWithSep)) {
    throw new Error('非法的文件目录');
  }
  return dir;
}

export function resolveStoredFile(record: StoredRecord, file: AttachedFile): string | null {
  if (!file.storedName) return null;
  const base = path.basename(file.storedName);
  if (!base || base !== file.storedName) return null;
  const ext = path.extname(base).toLowerCase();
  if (!ALLOWED_UPLOAD_EXTENSIONS.has(ext)) return null;
  try {
    const dir = recordUploadDir(record.owner_id, record.id);
    const target = path.resolve(dir, base);
    const dirWithSep = dir.endsWith(path.sep) ? dir : dir + path.sep;
    if (!target.startsWith(dirWithSep)) return null;
    return target;
  } catch {
    return null;
  }
}

export function normalizeOwnerFields(record: StoredRecord, users: StoredUser[]): StoredRecord {
  const owner = users.find((u) => u.id === record.owner_id);
  if (!owner) return record;
  return {
    ...record,
    owner_name: owner.display_name,
    owner_username: owner.username,
  };
}

export function toPublicUser(
  user: StoredUser,
  records?: StoredRecord[]
): PublicUser {
  const base: PublicUser = {
    id: user.id,
    username: user.username,
    display_name: user.display_name,
    department: user.department,
    role: user.role,
    status: user.status,
    must_change_password: user.must_change_password,
    last_login_at: user.last_login_at,
    created_at: user.created_at,
    updated_at: user.updated_at,
  };
  if (records) {
    const owned = records.filter((r) => r.owner_id === user.id);
    base.record_count = owned.length;
    base.last_submit_at = owned.reduce<string | null>((latest, r) => {
      const t = r.updatedAt || r.createdAt || '';
      return !latest || t > latest ? t : latest;
    }, null);
  }
  return base;
}

export function getOverallStatus(record: AwardRecord): FileValidityStatus {
  if (!record.files || record.files.length === 0) return 'missing';
  if (record.files.some((f) => f.status === 'missing')) return 'missing';
  if (record.files.every((f) => f.status === 'valid')) return 'valid';
  if (record.files.some((f) => f.status === 'path_only')) return 'path_only';
  return 'unchecked';
}

export function sanitizeString(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

const CATEGORY_FALLBACK = '其他';

export function normalizeIncomingRecord(
  raw: unknown,
  owner: StoredUser,
  existing?: StoredRecord
): { record: StoredRecord; files: AttachedFile[] } | { error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { error: '记录数据格式不正确' };
  }
  const input = raw as Record<string, unknown>;
  const title = sanitizeString(input.title, 300);
  if (!title) return { error: '请填写材料名称' };

  const now = new Date().toISOString();
  const category = sanitizeString(input.category, 60) || CATEGORY_FALLBACK;
  const awardLevel = sanitizeString(input.awardLevel, 120);
  const awardDate = sanitizeString(input.awardDate, 30);
  const issuer = sanitizeString(input.issuer, 200);
  const notes = sanitizeString(input.notes, 5000);

  const rawTags = Array.isArray(input.tags) ? input.tags : [];
  const tags = Array.from(
    new Set(
      rawTags
        .map((t) => sanitizeString(t, 40))
        .filter(Boolean)
        .slice(0, 30)
    )
  );

  const rawFiles = Array.isArray(input.files) ? input.files : [];
  if (rawFiles.length === 0) return { error: '请至少关联一个文件或路径' };
  if (rawFiles.length > 50) return { error: '关联文件数量不能超过 50 个' };

  const existingById = new Map<string, AttachedFile>();
  for (const f of existing?.files || []) existingById.set(f.id, f);

  const files: AttachedFile[] = [];
  const usedFileIds = new Set<string>();
  for (const item of rawFiles) {
    if (!item || typeof item !== 'object') continue;
    const f = item as Record<string, unknown>;
    let fileId = sanitizeString(f.id, 80);
    if (!isSafeId(fileId) || usedFileIds.has(fileId)) {
      fileId = generateId('file');
    }
    usedFileIds.add(fileId);
    const name = sanitizeString(f.name, 200) || '未命名文件';
    const filePath = sanitizeString(f.path, 1000) || name;
    const previous = existingById.get(fileId);
    const statusRaw = sanitizeString(f.status, 20);
    const status: FileValidityStatus =
      statusRaw === 'valid' || statusRaw === 'missing' || statusRaw === 'path_only' || statusRaw === 'unchecked'
        ? statusRaw
        : previous?.status || 'unchecked';
    const file: AttachedFile = {
      id: fileId,
      name,
      path: filePath,
      status,
      statusMessage: sanitizeString(f.statusMessage, 500) || previous?.statusMessage,
      lastCheckedAt: sanitizeString(f.lastCheckedAt, 40) || previous?.lastCheckedAt,
      size: typeof f.size === 'number' && Number.isFinite(f.size) ? f.size : previous?.size,
      mimeType: sanitizeString(f.mimeType, 120) || previous?.mimeType,
      hasLocalHandle: Boolean(f.hasLocalHandle),
      hasLocalBlob: Boolean(f.hasLocalBlob),
      // 服务器文件只能在保存上传后设置，避免伪造引用
      hasServerFile: false,
      storedName: undefined,
    };
    if (previous?.storedName && previous.hasServerFile) {
      file.hasServerFile = true;
      file.storedName = previous.storedName;
    }
    files.push(file);
  }
  if (files.length === 0) return { error: '请至少关联一个文件或路径' };

  const rawId = sanitizeString(input.id, 80);
  const id = existing?.id || (isSafeId(rawId) ? rawId : generateId('award'));
  const createdAt = existing?.createdAt ||
    (typeof input.createdAt === 'string' && !Number.isNaN(Date.parse(input.createdAt))
      ? input.createdAt
      : now);

  return {
    record: {
      id,
      title,
      category,
      awardLevel,
      awardDate,
      issuer,
      tags,
      notes,
      files,
      createdAt,
      updatedAt: now,
      owner_id: existing?.owner_id ?? owner.id,
      owner_name: existing?.owner_name ?? owner.display_name,
      owner_username: existing?.owner_username ?? owner.username,
      is_legacy: existing?.is_legacy,
    },
    files,
  };
}

export async function deleteRecordAssets(record: StoredRecord): Promise<void> {
  const fs = await import('node:fs/promises');
  for (const file of record.files || []) {
    const target = resolveStoredFile(record, file);
    if (!target) continue;
    try {
      await fs.unlink(target);
    } catch {
      // 文件可能不存在，忽略
    }
  }
  try {
    const dir = recordUploadDir(record.owner_id, record.id);
    await fs.rmdir(dir).catch(() => undefined);
  } catch {
    // 忽略
  }
}

export async function deleteUserAssets(userId: string): Promise<void> {
  if (!isSafeId(userId)) return;
  const fs = await import('node:fs/promises');
  const root = getUploadRoot();
  const dir = path.resolve(root, userId);
  const rootWithSep = root.endsWith(path.sep) ? root : root + path.sep;
  if (!dir.startsWith(rootWithSep)) return;
  try {
    await fs.rm(dir, { recursive: true, force: true });
  } catch {
    // 忽略
  }
}

export async function writeAudit(entry: {
  actor?: StoredUser | null;
  actorUsername?: string;
  action: string;
  targetType?: string;
  targetId?: string;
  targetName?: string;
  detail?: string;
  ip?: string;
}): Promise<void> {
  await ensureInitialized();
  const now = new Date().toISOString();
  const record: StoredAudit = {
    id: generateId('audit'),
    actor_id: entry.actor?.id ?? null,
    actor_username: entry.actor?.username ?? entry.actorUsername ?? 'anonymous',
    target_type: entry.targetType ?? 'system',
    target_id: entry.targetId ?? '',
    target_name: entry.targetName ?? '',
    action: entry.action,
    detail: (entry.detail ?? '').slice(0, 500),
    ip: entry.ip ?? '',
    created_at: now,
  };
  await updateCollection<StoredAudit, void>('audit', (items) => {
    items.push(record);
    if (items.length > 5000) items.splice(0, items.length - 5000);
  });
}

export async function readRecords(): Promise<StoredRecord[]> {
  await ensureInitialized();
  return readCollection<StoredRecord>('records');
}
