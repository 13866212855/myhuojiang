#!/usr/bin/env node
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LEN = 64;
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';

function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, KEY_LEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
    maxmem: 64 * 1024 * 1024,
  });
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString('hex')}$${hash.toString('hex')}`;
}

function generatePassword(length = 12) {
  for (let attempt = 0; attempt < 20; attempt++) {
    let out = '';
    for (let i = 0; i < length; i++) {
      out += ALPHABET[crypto.randomInt(0, ALPHABET.length)];
    }
    if (/[A-Za-z]/.test(out) && /\d/.test(out)) return out;
  }
  return `MyHj${crypto.randomInt(100000, 999999)}a`;
}

async function readJson(file, fallback) {
  try {
    const raw = await fs.readFile(file, 'utf8');
    return JSON.parse(raw);
  } catch (err) {
    if (err && err.code === 'ENOENT') return fallback;
    throw err;
  }
}

async function writeJsonAtomic(file, data) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(data, null, 2), 'utf8');
  await fs.rename(tmp, file);
}

async function main() {
  const dataDir = process.env.DATA_DIR || './data';
  const username = (process.argv[2] || process.env.ADMIN_USERNAME || 'admin').trim().toLowerCase();
  if (!/^[a-z0-9_]{3,32}$/.test(username)) {
    console.error('用户名格式不正确，需为 3-32 位小写字母、数字或下划线');
    process.exit(1);
  }

  const usersFile = path.join(dataDir, 'users.json');
  const users = await readJson(usersFile, []);
  if (!Array.isArray(users)) {
    console.error('users.json 格式异常');
    process.exit(1);
  }

  const tempPassword = generatePassword(12);
  const now = new Date().toISOString();
  let user = users.find((u) => u.username === username);
  if (!user) {
    user = {
      id: `u-${crypto.randomBytes(8).toString('hex')}`,
      username,
      display_name: '系统管理员',
      department: '',
      role: 'admin',
      status: 'active',
      password_hash: '',
      must_change_password: true,
      last_login_at: null,
      created_at: now,
      updated_at: now,
    };
    users.push(user);
  }
  user.role = 'admin';
  user.status = 'active';
  user.password_hash = hashPassword(tempPassword);
  user.must_change_password = true;
  user.updated_at = now;
  await writeJsonAtomic(usersFile, users);

  const sessionsFile = path.join(dataDir, 'sessions.json');
  const sessions = await readJson(sessionsFile, []);
  if (Array.isArray(sessions) && sessions.some((s) => s.user_id === user.id)) {
    await writeJsonAtomic(
      sessionsFile,
      sessions.filter((s) => s.user_id !== user.id)
    );
  }

  console.log('');
  console.log('============================================================');
  console.log('[myhuojiang] 管理员密码已重置');
  console.log(`[myhuojiang] 用户名: ${user.username}`);
  console.log(`[myhuojiang] 临时密码: ${tempPassword}`);
  console.log('[myhuojiang] 登录后必须立即修改密码（仅本次显示，请妥善保存）');
  console.log('============================================================');
  console.log('');
}

main().catch((err) => {
  console.error('重置管理员密码失败:', err && err.message ? err.message : err);
  process.exit(1);
});
