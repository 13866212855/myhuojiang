import type {
  AuditEntry,
  AwardRecord,
  PublicUser,
  RecognizeResult,
} from '@/lib/types';

export class ApiError extends Error {
  status: number;
  mustChangePassword: boolean;

  constructor(message: string, status: number, mustChangePassword = false) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.mustChangePassword = mustChangePassword;
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      credentials: 'include',
      ...init,
    });
  } catch {
    throw new ApiError('无法连接服务器，请检查网络或服务状态。', 0);
  }
  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }
  if (!res.ok) {
    const payload = (data || {}) as { error?: string; must_change_password?: boolean };
    throw new ApiError(
      payload.error || `请求失败（状态码 ${res.status}）`,
      res.status,
      Boolean(payload.must_change_password)
    );
  }
  return (data || {}) as T;
}

function jsonInit(method: string, body?: unknown): RequestInit {
  return {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  };
}

export function getServerFileUrl(recordId: string, fileId: string): string {
  return `/api/records/${encodeURIComponent(recordId)}/files/${encodeURIComponent(fileId)}`;
}

// ---------- 认证 ----------

export function apiLogin(username: string, password: string) {
  return request<{ user: PublicUser; must_change_password: boolean }>(
    '/api/auth/login',
    jsonInit('POST', { username, password })
  );
}

export function apiLogout() {
  return request<{ ok: boolean }>('/api/auth/logout', jsonInit('POST'));
}

export function apiLogoutAll() {
  return request<{ ok: boolean }>('/api/auth/logout-all', jsonInit('POST'));
}

export function apiMe() {
  return request<{ user: PublicUser; must_change_password: boolean }>('/api/auth/me');
}

export function apiUpdateProfile(data: { display_name?: string; department?: string }) {
  return request<{ user: PublicUser }>('/api/auth/me', jsonInit('PATCH', data));
}

export function apiChangePassword(oldPassword: string, newPassword: string) {
  return request<{ ok: boolean }>(
    '/api/auth/me/password',
    jsonInit('POST', { old_password: oldPassword, new_password: newPassword })
  );
}

// ---------- 材料记录 ----------

export interface RecordQuery {
  scope?: 'mine' | 'all';
  owner_id?: string;
  q?: string;
  category?: string;
  year?: string;
  awardLevel?: string;
  status?: string;
  page?: number;
  pageSize?: number;
}

export async function apiFetchRecords(params: RecordQuery = {}) {
  const sp = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      sp.set(key, String(value));
    }
  });
  const qs = sp.toString();
  return request<{ items: AwardRecord[]; total: number; page: number; pageSize: number }>(
    `/api/records${qs ? `?${qs}` : ''}`
  );
}

export function apiSaveRecord(
  record: AwardRecord,
  blobs: Map<string, Blob>,
  isEdit: boolean
) {
  const form = new FormData();
  const payload: AwardRecord = {
    ...record,
    files: record.files.map((f) => ({
      ...f,
      hasLocalHandle: false,
      hasLocalBlob: false,
    })),
  };
  form.append('record', JSON.stringify(payload));
  blobs.forEach((blob, fileId) => {
    const meta = record.files.find((f) => f.id === fileId);
    form.append(`file__${fileId}`, blob, meta?.name || 'file');
  });
  return request<{ record: AwardRecord }>(
    isEdit ? `/api/records/${encodeURIComponent(record.id)}` : '/api/records',
    { method: isEdit ? 'PATCH' : 'POST', body: form }
  );
}

export function apiDeleteRecord(id: string) {
  return request<{ ok: boolean }>(`/api/records/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

// ---------- 成员管理（管理员） ----------

export interface MemberQuery {
  q?: string;
  role?: string;
  status?: string;
  page?: number;
  pageSize?: number;
}

export async function apiFetchMembers(params: MemberQuery = {}) {
  const sp = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      sp.set(key, String(value));
    }
  });
  const qs = sp.toString();
  return request<{ items: PublicUser[]; total: number; page: number; pageSize: number }>(
    `/api/members${qs ? `?${qs}` : ''}`
  );
}

export function apiCreateMember(data: {
  username: string;
  display_name: string;
  department?: string;
  role?: 'admin' | 'member';
}) {
  return request<{ user: PublicUser; initial_password: string }>(
    '/api/members',
    jsonInit('POST', data)
  );
}

export function apiUpdateMember(
  id: string,
  data: {
    display_name?: string;
    department?: string;
    role?: 'admin' | 'member';
    status?: 'active' | 'disabled';
  }
) {
  return request<{ user: PublicUser }>(
    `/api/members/${encodeURIComponent(id)}`,
    jsonInit('PATCH', data)
  );
}

export function apiResetMemberPassword(id: string) {
  return request<{ user: PublicUser; initial_password: string }>(
    `/api/members/${encodeURIComponent(id)}/password`,
    jsonInit('POST')
  );
}

export function apiDeleteMember(id: string) {
  return request<{ ok: boolean }>(`/api/members/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

// ---------- 审计日志（管理员） ----------

export async function apiFetchAudit(params: { page?: number; pageSize?: number; action?: string } = {}) {
  const sp = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      sp.set(key, String(value));
    }
  });
  const qs = sp.toString();
  return request<{ items: AuditEntry[]; total: number; page: number; pageSize: number }>(
    `/api/audit${qs ? `?${qs}` : ''}`
  );
}

// ---------- 图片智能识别 ----------

export function apiRecognizeImage(blob: Blob, filename = 'certificate.jpg') {
  const form = new FormData();
  form.append('image', blob, filename);
  return request<{ data: RecognizeResult }>('/api/recognize', {
    method: 'POST',
    body: form,
  });
}
