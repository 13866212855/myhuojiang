import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { AwardRecord } from '@/lib/types';
import { generateId, generatePassword, hashPassword } from './crypto';

export type Role = 'admin' | 'member';
export type UserStatus = 'active' | 'disabled';

export interface StoredUser {
  id: string;
  username: string;
  display_name: string;
  department: string;
  role: Role;
  status: UserStatus;
  password_hash: string;
  must_change_password: boolean;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface StoredSession {
  id: string;
  user_id: string;
  expires_at: string;
  created_at: string;
  user_agent: string;
}

export interface StoredRecord extends AwardRecord {
  owner_id: string;
  owner_name: string;
  owner_username: string;
  is_legacy?: boolean;
}

export interface StoredAudit {
  id: string;
  actor_id: string | null;
  actor_username: string;
  target_type: string;
  target_id: string;
  target_name: string;
  action: string;
  detail: string;
  ip: string;
  created_at: string;
}

type CollectionName = 'users' | 'sessions' | 'records' | 'audit';

const FILE_BY_COLLECTION: Record<CollectionName, string> = {
  users: 'users.json',
  sessions: 'sessions.json',
  records: 'records.json',
  audit: 'audit.json',
};

export function getDataDir(): string {
  const configured = process.env.DATA_DIR?.trim();
  return configured ? path.resolve(configured) : path.join(process.cwd(), 'data');
}

export function getUploadRoot(): string {
  return path.join(getDataDir(), 'uploads');
}

export function ensureDataDirs(): void {
  fs.mkdirSync(getDataDir(), { recursive: true });
  fs.mkdirSync(getUploadRoot(), { recursive: true });
}

function collectionPath(name: CollectionName): string {
  return path.join(getDataDir(), FILE_BY_COLLECTION[name]);
}

type GlobalLockState = { __myhjStoreLock?: Promise<unknown>; __myhjInit?: Promise<void> };
const globalState = globalThis as unknown as GlobalLockState;

function withLock<T>(fn: () => Promise<T> | T): Promise<T> {
  const previous = globalState.__myhjStoreLock || Promise.resolve();
  const next = previous.then(fn, fn);
  globalState.__myhjStoreLock = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

function readCollectionRaw<T>(name: CollectionName): T[] {
  const file = collectionPath(name);
  try {
    const text = fs.readFileSync(file, 'utf8');
    if (!text.trim()) return [];
    const parsed = JSON.parse(text);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code !== 'ENOENT') {
      console.error(`[store] 读取 ${name} 数据失败:`, err instanceof Error ? err.message : err);
    }
    return [];
  }
}

function writeCollectionRaw<T>(name: CollectionName, items: T[]): void {
  ensureDataDirs();
  const file = collectionPath(name);
  const tmp = `${file}.tmp-${process.pid}-${crypto.randomBytes(4).toString('hex')}`;
  fs.writeFileSync(tmp, JSON.stringify(items, null, 2), 'utf8');
  fs.renameSync(tmp, file);
}

export async function readCollection<T>(name: CollectionName): Promise<T[]> {
  return readCollectionRaw<T>(name);
}

export async function updateCollection<T, R>(
  name: CollectionName,
  updater: (items: T[]) => R | Promise<R>
): Promise<R> {
  return withLock(async () => {
    const items = readCollectionRaw<T>(name);
    const result = await updater(items);
    writeCollectionRaw<T>(name, items);
    return result;
  });
}

export async function writeCollection<T>(name: CollectionName, items: T[]): Promise<void> {
  return withLock(() => {
    writeCollectionRaw<T>(name, items);
  });
}

async function initializeStore(): Promise<void> {
  ensureDataDirs();
  await updateCollection<StoredUser, void>('users', (users) => {
    if (users.length > 0) return;
    const rawUsername = (process.env.ADMIN_USERNAME || 'admin').trim().toLowerCase();
    const username = /^[a-z0-9_]{3,32}$/.test(rawUsername) ? rawUsername : 'admin';
    const envPassword = process.env.ADMIN_INITIAL_PASSWORD?.trim() || '';
    const password = envPassword || generatePassword(12);
    const now = new Date().toISOString();
    const admin: StoredUser = {
      id: generateId('u'),
      username,
      display_name: '系统管理员',
      department: '信息中心',
      role: 'admin',
      status: 'active',
      password_hash: hashPassword(password),
      must_change_password: true,
      last_login_at: null,
      created_at: now,
      updated_at: now,
    };
    users.push(admin);
    console.log('============================================================');
    console.log('[myhuojiang] 已创建初始管理员账号');
    console.log(`[myhuojiang] 用户名: ${username}`);
    if (envPassword) {
      console.log('[myhuojiang] 初始密码: 使用环境变量 ADMIN_INITIAL_PASSWORD 中的值');
    } else {
      console.log(`[myhuojiang] 初始密码: ${password} （仅显示一次，请立即保存）`);
    }
    console.log('[myhuojiang] 首次登录后必须修改密码');
    console.log('============================================================');
  });
}

export function ensureInitialized(): Promise<void> {
  if (!globalState.__myhjInit) {
    globalState.__myhjInit = initializeStore().catch((err) => {
      globalState.__myhjInit = undefined;
      throw err;
    });
  }
  return globalState.__myhjInit;
}
