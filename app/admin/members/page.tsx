'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Plus,
  Search,
  RefreshCw,
  Pencil,
  KeyRound,
  Trash2,
  FolderOpen,
  Copy,
  Check,
  AlertCircle,
  CheckCircle2,
  X,
  ChevronLeft,
  ChevronRight,
  UserX,
  UserCheck,
  ShieldAlert,
} from 'lucide-react';
import AdminShell from '@/components/AdminShell';
import FilePreviewModal from '@/components/FilePreviewModal';
import {
  apiCreateMember,
  apiDeleteMember,
  apiFetchMembers,
  apiFetchRecords,
  apiResetMemberPassword,
  apiUpdateMember,
} from '@/lib/api-client';
import type { AwardRecord, PublicUser } from '@/lib/types';

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function AdminMembersPage() {
  const [members, setMembers] = useState<PublicUser[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize] = useState(10);
  const [loading, setLoading] = useState(true);
  const [qInput, setQInput] = useState('');
  const [query, setQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // 新建 / 编辑弹窗
  const [createOpen, setCreateOpen] = useState(false);
  const [createUsername, setCreateUsername] = useState('');
  const [createDisplayName, setCreateDisplayName] = useState('');
  const [createDepartment, setCreateDepartment] = useState('');
  const [createRole, setCreateRole] = useState<'member' | 'admin'>('member');
  const [creating, setCreating] = useState(false);

  const [editTarget, setEditTarget] = useState<PublicUser | null>(null);
  const [editDisplayName, setEditDisplayName] = useState('');
  const [editDepartment, setEditDepartment] = useState('');
  const [editRole, setEditRole] = useState<'member' | 'admin'>('member');
  const [savingEdit, setSavingEdit] = useState(false);

  // 一次性密码展示
  const [credential, setCredential] = useState<{
    username: string;
    displayName: string;
    password: string;
    title: string;
  } | null>(null);
  const [copiedCredential, setCopiedCredential] = useState(false);

  const [resetTarget, setResetTarget] = useState<PublicUser | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PublicUser | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // 成员材料查看
  const [recordsTarget, setRecordsTarget] = useState<PublicUser | null>(null);
  const [memberRecords, setMemberRecords] = useState<AwardRecord[]>([]);
  const [recordsLoading, setRecordsLoading] = useState(false);
  const [previewRecord, setPreviewRecord] = useState<AwardRecord | null>(null);

  const loadMembers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetchMembers({
        q: query,
        role: roleFilter,
        status: statusFilter,
        page,
        pageSize,
      });
      setMembers(res.items);
      setTotal(res.total);
      const maxPage = Math.max(1, Math.ceil(res.total / pageSize));
      if (page > maxPage) setPage(maxPage);
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : '加载成员列表失败。',
      });
    } finally {
      setLoading(false);
    }
  }, [query, roleFilter, statusFilter, page, pageSize]);

  useEffect(() => {
    loadMembers();
  }, [loadMembers]);

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const handleSearch = () => {
    setPage(1);
    setQuery(qInput.trim());
  };

  const refreshAll = () => {
    setNotice(null);
    loadMembers();
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    const username = createUsername.trim().toLowerCase();
    const displayName = createDisplayName.trim();
    if (!/^[a-z0-9_]{3,32}$/.test(username)) {
      setNotice({ type: 'error', text: '用户名需为 3-32 位小写字母、数字或下划线。' });
      return;
    }
    if (!displayName) {
      setNotice({ type: 'error', text: '请填写成员姓名。' });
      return;
    }
    setCreating(true);
    try {
      const res = await apiCreateMember({
        username,
        display_name: displayName,
        department: createDepartment.trim(),
        role: createRole,
      });
      setCreateOpen(false);
      setCreateUsername('');
      setCreateDisplayName('');
      setCreateDepartment('');
      setCreateRole('member');
      setCredential({
        username: res.user.username,
        displayName: res.user.display_name,
        password: res.initial_password,
        title: '成员创建成功',
      });
      await loadMembers();
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof Error ? err.message : '创建成员失败。' });
    } finally {
      setCreating(false);
    }
  };

  const openEdit = (member: PublicUser) => {
    setNotice(null);
    setEditTarget(member);
    setEditDisplayName(member.display_name);
    setEditDepartment(member.department || '');
    setEditRole(member.role);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    setNotice(null);
    if (!editDisplayName.trim()) {
      setNotice({ type: 'error', text: '请填写成员姓名。' });
      return;
    }
    setSavingEdit(true);
    try {
      await apiUpdateMember(editTarget.id, {
        display_name: editDisplayName.trim(),
        department: editDepartment.trim(),
        role: editRole,
      });
      setEditTarget(null);
      setNotice({ type: 'success', text: '成员信息已更新。' });
      await loadMembers();
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof Error ? err.message : '保存失败。' });
    } finally {
      setSavingEdit(false);
    }
  };

  const handleToggleStatus = async (member: PublicUser) => {
    setNotice(null);
    setBusyId(member.id);
    try {
      const nextStatus = member.status === 'active' ? 'disabled' : 'active';
      await apiUpdateMember(member.id, { status: nextStatus });
      setNotice({
        type: 'success',
        text: nextStatus === 'disabled' ? `已停用成员 ${member.display_name}。` : `已启用成员 ${member.display_name}。`,
      });
      await loadMembers();
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof Error ? err.message : '操作失败。' });
    } finally {
      setBusyId(null);
    }
  };

  const handleResetPassword = async () => {
    if (!resetTarget) return;
    setNotice(null);
    setBusyId(resetTarget.id);
    try {
      const res = await apiResetMemberPassword(resetTarget.id);
      const target = resetTarget;
      setResetTarget(null);
      setCredential({
        username: res.user.username,
        displayName: res.user.display_name,
        password: res.initial_password,
        title: `已重置 ${target.display_name} 的密码`,
      });
      await loadMembers();
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof Error ? err.message : '重置密码失败。' });
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setNotice(null);
    setBusyId(deleteTarget.id);
    try {
      await apiDeleteMember(deleteTarget.id);
      setNotice({ type: 'success', text: `已删除成员 ${deleteTarget.display_name} 及其名下材料。` });
      setDeleteTarget(null);
      await loadMembers();
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof Error ? err.message : '删除成员失败。' });
      setDeleteTarget(null);
    } finally {
      setBusyId(null);
    }
  };

  const openMemberRecords = async (member: PublicUser) => {
    setRecordsTarget(member);
    setMemberRecords([]);
    setRecordsLoading(true);
    try {
      const res = await apiFetchRecords({ scope: 'all', owner_id: member.id, pageSize: 500 });
      setMemberRecords(res.items);
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof Error ? err.message : '加载成员材料失败。' });
    } finally {
      setRecordsLoading(false);
    }
  };

  const handleCopyCredential = async () => {
    if (!credential) return;
    const text = `用户名：${credential.username}\n初始密码：${credential.password}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCredential(true);
      setTimeout(() => setCopiedCredential(false), 1800);
    } catch {
      // 忽略
    }
  };

  return (
    <AdminShell active="members">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">成员管理</h1>
          <p className="mt-1 text-sm text-slate-600">
            创建和管理系统成员账号、角色权限与密码重置。新成员的初始密码仅在创建时显示一次。
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setNotice(null);
            setCreateOpen(true);
          }}
          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          <span>新增成员</span>
        </button>
      </div>

      {notice && (
        <div
          className={`flex items-start gap-2 rounded-xl border px-4 py-3 text-sm ${
            notice.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-red-200 bg-red-50 text-red-700'
          }`}
        >
          {notice.type === 'success' ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          )}
          <span className="flex-1">{notice.text}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="关闭提示"
            className="text-current opacity-60 hover:opacity-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-1 flex-col gap-2.5 sm:flex-row sm:items-center">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={qInput}
                onChange={(e) => setQInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleSearch();
                  }
                }}
                placeholder="搜索用户名、姓名或科室..."
                className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>
            <button
              type="button"
              onClick={handleSearch}
              className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              搜索
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="按角色筛选"
              value={roleFilter}
              onChange={(e) => {
                setRoleFilter(e.target.value);
                setPage(1);
              }}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-blue-600 focus:outline-none"
            >
              <option value="">全部角色</option>
              <option value="admin">管理员</option>
              <option value="member">普通成员</option>
            </select>
            <select
              aria-label="按状态筛选"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-blue-600 focus:outline-none"
            >
              <option value="">全部状态</option>
              <option value="active">正常</option>
              <option value="disabled">已停用</option>
            </select>
            <button
              type="button"
              onClick={refreshAll}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              刷新
            </button>
          </div>
        </div>
        <p className="mt-3 text-xs text-slate-500 tabular-nums">共 {total} 名成员</p>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600">
                <th className="py-3 pl-5 pr-3 whitespace-nowrap">成员</th>
                <th className="px-3 py-3 whitespace-nowrap">科室</th>
                <th className="px-3 py-3 whitespace-nowrap">角色</th>
                <th className="px-3 py-3 whitespace-nowrap">状态</th>
                <th className="px-3 py-3 whitespace-nowrap">材料数</th>
                <th className="px-3 py-3 whitespace-nowrap">最近提交</th>
                <th className="px-3 py-3 whitespace-nowrap">最近登录</th>
                <th className="py-3 pl-3 pr-5 text-right whitespace-nowrap">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-5 py-10 text-center text-sm text-slate-500">
                    正在加载成员列表...
                  </td>
                </tr>
              ) : members.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-5 py-10 text-center text-sm text-slate-500">
                    暂无符合条件的成员
                  </td>
                </tr>
              ) : (
                members.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50/70">
                    <td className="py-3 pl-5 pr-3">
                      <div className="font-medium text-slate-900 whitespace-nowrap">{m.display_name}</div>
                      <div className="font-mono text-xs text-slate-500">{m.username}</div>
                    </td>
                    <td className="px-3 py-3 text-slate-600 whitespace-nowrap">{m.department || '—'}</td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <span
                        className={`text-xs font-medium ${
                          m.role === 'admin' ? 'text-blue-700' : 'text-slate-700'
                        }`}
                      >
                        {m.role === 'admin' ? '管理员' : '普通成员'}
                      </span>
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-medium ${
                          m.status === 'active' ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            m.status === 'active' ? 'bg-emerald-600' : 'bg-red-600'
                          }`}
                        />
                        {m.status === 'active' ? '正常' : '已停用'}
                      </span>
                    </td>
                    <td className="px-3 py-3 font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                      {m.record_count ?? 0} 条
                    </td>
                    <td className="px-3 py-3 font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                      {formatDateTime(m.last_submit_at)}
                    </td>
                    <td className="px-3 py-3 font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                      {formatDateTime(m.last_login_at)}
                    </td>
                    <td className="py-3 pl-3 pr-5 text-right whitespace-nowrap">
                      <div className="inline-flex flex-wrap items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => openMemberRecords(m)}
                          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50 whitespace-nowrap"
                        >
                          <FolderOpen className="h-3.5 w-3.5" />
                          材料
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(m)}
                          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 whitespace-nowrap"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          编辑
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setNotice(null);
                            setResetTarget(m);
                          }}
                          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 whitespace-nowrap"
                        >
                          <KeyRound className="h-3.5 w-3.5" />
                          重置密码
                        </button>
                        <button
                          type="button"
                          disabled={busyId === m.id}
                          onClick={() => handleToggleStatus(m)}
                          className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium whitespace-nowrap disabled:opacity-50 ${
                            m.status === 'active'
                              ? 'text-amber-700 hover:bg-amber-50'
                              : 'text-emerald-700 hover:bg-emerald-50'
                          }`}
                        >
                          {m.status === 'active' ? (
                            <>
                              <UserX className="h-3.5 w-3.5" />
                              停用
                            </>
                          ) : (
                            <>
                              <UserCheck className="h-3.5 w-3.5" />
                              启用
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setNotice(null);
                            setDeleteTarget(m);
                          }}
                          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-slate-600 hover:bg-red-50 hover:text-red-700 whitespace-nowrap"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          删除
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-slate-200 px-5 py-3">
            <span className="text-xs text-slate-500 tabular-nums">
              第 {page} / {totalPages} 页
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                上一页
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
              >
                下一页
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </section>

      {/* 新增成员弹窗 */}
      {createOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-member-title"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h2 id="create-member-title" className="text-base font-semibold text-slate-900">
                新增成员
              </h2>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                aria-label="关闭"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-4 p-6">
              <div>
                <label htmlFor="cm-username" className="mb-1.5 block text-sm font-medium text-slate-800">
                  用户名 <span className="text-red-600">*</span>
                </label>
                <input
                  id="cm-username"
                  type="text"
                  value={createUsername}
                  onChange={(e) => setCreateUsername(e.target.value)}
                  placeholder="3-32 位小写字母、数字或下划线，如 zhangsan"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2 font-mono text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
              </div>
              <div>
                <label htmlFor="cm-name" className="mb-1.5 block text-sm font-medium text-slate-800">
                  姓名 / 显示名称 <span className="text-red-600">*</span>
                </label>
                <input
                  id="cm-name"
                  type="text"
                  value={createDisplayName}
                  onChange={(e) => setCreateDisplayName(e.target.value)}
                  placeholder="如：张三"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
              </div>
              <div>
                <label htmlFor="cm-dept" className="mb-1.5 block text-sm font-medium text-slate-800">
                  科室 / 教研组
                </label>
                <input
                  id="cm-dept"
                  type="text"
                  value={createDepartment}
                  onChange={(e) => setCreateDepartment(e.target.value)}
                  placeholder="选填，如：信息科技教研组"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
              </div>
              <div>
                <label htmlFor="cm-role" className="mb-1.5 block text-sm font-medium text-slate-800">
                  角色
                </label>
                <select
                  id="cm-role"
                  value={createRole}
                  onChange={(e) => setCreateRole(e.target.value as 'member' | 'admin')}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                >
                  <option value="member">普通成员（仅管理自己的材料）</option>
                  <option value="admin">管理员（可管理全站成员与材料）</option>
                </select>
              </div>
              <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
                创建后系统会自动生成 12 位随机初始密码并仅显示一次，成员首次登录时需修改密码。
              </p>
              <div className="flex justify-end gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50"
                >
                  {creating ? '创建中...' : '创建成员'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 编辑成员弹窗 */}
      {editTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-member-title"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h2 id="edit-member-title" className="text-base font-semibold text-slate-900">
                编辑成员：{editTarget.username}
              </h2>
              <button
                type="button"
                onClick={() => setEditTarget(null)}
                aria-label="关闭"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSaveEdit} className="space-y-4 p-6">
              <div>
                <label htmlFor="em-name" className="mb-1.5 block text-sm font-medium text-slate-800">
                  姓名 / 显示名称
                </label>
                <input
                  id="em-name"
                  type="text"
                  value={editDisplayName}
                  onChange={(e) => setEditDisplayName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
              </div>
              <div>
                <label htmlFor="em-dept" className="mb-1.5 block text-sm font-medium text-slate-800">
                  科室 / 教研组
                </label>
                <input
                  id="em-dept"
                  type="text"
                  value={editDepartment}
                  onChange={(e) => setEditDepartment(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
              </div>
              <div>
                <label htmlFor="em-role" className="mb-1.5 block text-sm font-medium text-slate-800">
                  角色
                </label>
                <select
                  id="em-role"
                  value={editRole}
                  onChange={(e) => setEditRole(e.target.value as 'member' | 'admin')}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                >
                  <option value="member">普通成员</option>
                  <option value="admin">管理员</option>
                </select>
              </div>
              <div className="flex justify-end gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setEditTarget(null)}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50"
                >
                  {savingEdit ? '保存中...' : '保存修改'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 一次性密码展示 */}
      {credential && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="credential-title"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-blue-50 text-blue-700">
                <KeyRound className="h-5 w-5" />
              </div>
              <div>
                <h3 id="credential-title" className="text-base font-semibold text-slate-900">
                  {credential.title}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  请立即复制并通过安全方式告知成员 <strong>{credential.displayName}</strong>。关闭此窗口后，初始密码将无法再次查看。
                </p>
              </div>
            </div>
            <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm">
              <div className="flex items-center justify-between gap-3">
                <span className="text-slate-500">用户名</span>
                <span className="font-mono font-semibold text-slate-900">{credential.username}</span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-slate-500">初始密码</span>
                <span className="font-mono font-semibold tracking-wider text-slate-900">
                  {credential.password}
                </span>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={handleCopyCredential}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                {copiedCredential ? (
                  <Check className="h-3.5 w-3.5 text-emerald-700" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {copiedCredential ? '已复制' : '复制账号密码'}
              </button>
              <button
                type="button"
                onClick={() => setCredential(null)}
                className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800"
              >
                我已保存，关闭
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 重置密码确认 */}
      {resetTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber-50 text-amber-700">
                <ShieldAlert className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-slate-900">确认重置密码？</h3>
                <p className="mt-1 text-sm leading-relaxed text-slate-600">
                  将为成员「{resetTarget.display_name}（{resetTarget.username}）」生成新的随机初始密码，其所有已登录设备会立即退出，下次登录需重新设置密码。
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                取消
              </button>
              <button
                type="button"
                disabled={busyId === resetTarget.id}
                onClick={handleResetPassword}
                className="rounded-lg bg-amber-700 px-4 py-2 text-sm font-medium text-white hover:bg-amber-800 disabled:opacity-50"
              >
                {busyId === resetTarget.id ? '重置中...' : '确认重置'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 删除成员确认 */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-red-50 text-red-700">
                <Trash2 className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-slate-900">确认删除成员？</h3>
                <p className="mt-1 text-sm leading-relaxed text-slate-600">
                  即将删除成员「{deleteTarget.display_name}（{deleteTarget.username}）」，同时永久删除其名下
                  <strong className="text-red-700"> {deleteTarget.record_count ?? 0} 条 </strong>
                  材料记录和已上传附件，此操作不可恢复。
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                取消
              </button>
              <button
                type="button"
                disabled={busyId === deleteTarget.id}
                onClick={handleDelete}
                className="rounded-lg bg-red-700 px-4 py-2 text-sm font-medium text-white hover:bg-red-800 disabled:opacity-50"
              >
                {busyId === deleteTarget.id ? '删除中...' : '确认删除'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 成员材料列表弹窗 */}
      {recordsTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="member-records-title"
        >
          <div className="flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between gap-4 border-b border-slate-200 px-6 py-4">
              <div>
                <h2 id="member-records-title" className="text-base font-semibold text-slate-900">
                  {recordsTarget.display_name} 的材料记录
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  用户名：{recordsTarget.username}，共 {memberRecords.length} 条
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRecordsTarget(null)}
                aria-label="关闭"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5">
              {recordsLoading ? (
                <p className="py-10 text-center text-sm text-slate-500">正在加载...</p>
              ) : memberRecords.length === 0 ? (
                <p className="py-10 text-center text-sm text-slate-500">该成员暂无材料记录</p>
              ) : (
                <div className="overflow-x-auto rounded-lg border border-slate-200">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                        <th className="px-3 py-2.5 whitespace-nowrap">材料名称</th>
                        <th className="px-3 py-2.5 whitespace-nowrap">类型</th>
                        <th className="px-3 py-2.5 whitespace-nowrap">获奖日期</th>
                        <th className="px-3 py-2.5 whitespace-nowrap">附件</th>
                        <th className="px-3 py-2.5 text-right whitespace-nowrap">操作</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {memberRecords.map((r) => (
                        <tr key={r.id}>
                          <td className="px-3 py-2.5 font-medium text-slate-900">{r.title}</td>
                          <td className="px-3 py-2.5 text-slate-600 whitespace-nowrap">{r.category}</td>
                          <td className="px-3 py-2.5 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                            {r.awardDate || '—'}
                          </td>
                          <td className="px-3 py-2.5 text-xs text-slate-600 whitespace-nowrap">
                            {r.files.length} 个
                          </td>
                          <td className="px-3 py-2.5 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => setPreviewRecord(r)}
                              className="text-xs font-medium text-blue-700 hover:underline"
                            >
                              查看
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {previewRecord && (
        <FilePreviewModal
          key={previewRecord.id}
          record={previewRecord}
          onClose={() => setPreviewRecord(null)}
          onEditRecord={() => setPreviewRecord(null)}
        />
      )}
    </AdminShell>
  );
}
