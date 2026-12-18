'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, ChevronLeft, ChevronRight, AlertCircle } from 'lucide-react';
import AdminShell from '@/components/AdminShell';
import { apiFetchAudit } from '@/lib/api-client';
import type { AuditEntry } from '@/lib/types';

const ACTION_LABELS: Record<string, string> = {
  'auth.login': '登录成功',
  'auth.login_failed': '登录失败',
  'auth.login_disabled': '停用账号尝试登录',
  'auth.logout': '退出登录',
  'auth.logout_all': '退出所有设备',
  'auth.profile_update': '更新个人资料',
  'auth.password_change': '修改密码',
  'record.create': '新增材料记录',
  'record.update': '更新材料记录',
  'record.delete': '删除材料记录',
  'member.create': '创建成员',
  'member.update': '更新成员',
  'member.disable': '停用成员',
  'member.enable': '启用成员',
  'member.delete': '删除成员',
  'member.reset_password': '重置成员密码',
};

function actionLabel(action: string): string {
  return ACTION_LABELS[action] || action;
}

function formatDateTime(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

const PAGE_SIZE = 20;

export default function AdminAuditPage() {
  const [items, setItems] = useState<AuditEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [action, setAction] = useState('');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  const loadAudit = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await apiFetchAudit({ page, pageSize: PAGE_SIZE, action });
      setItems(res.items);
      setTotal(res.total);
      const maxPage = Math.max(1, Math.ceil(res.total / PAGE_SIZE));
      if (page > maxPage) setPage(maxPage);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '加载审计日志失败。');
    } finally {
      setLoading(false);
    }
  }, [page, action]);

  useEffect(() => {
    loadAudit();
  }, [loadAudit]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <AdminShell active="audit">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">审计日志</h1>
          <p className="mt-1 text-sm text-slate-600">
            记录登录、成员管理及材料增删改等关键操作，最新记录显示在最前（最多保留最近 5000 条）。
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="按操作类型筛选"
            value={action}
            onChange={(e) => {
              setAction(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-blue-600 focus:outline-none"
          >
            <option value="">全部操作</option>
            {Object.entries(ACTION_LABELS).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={loadAudit}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            刷新
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600">
                <th className="py-3 pl-5 pr-3 whitespace-nowrap">时间</th>
                <th className="px-3 py-3 whitespace-nowrap">操作人</th>
                <th className="px-3 py-3 whitespace-nowrap">操作类型</th>
                <th className="px-3 py-3 whitespace-nowrap">操作对象</th>
                <th className="px-3 py-3 whitespace-nowrap">详情</th>
                <th className="py-3 pl-3 pr-5 whitespace-nowrap">IP</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-5 py-10 text-center text-sm text-slate-500">
                    正在加载审计日志...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-10 text-center text-sm text-slate-500">
                    暂无审计日志
                  </td>
                </tr>
              ) : (
                items.map((entry) => (
                  <tr key={entry.id} className="hover:bg-slate-50/70">
                    <td className="py-3 pl-5 pr-3 font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                      {formatDateTime(entry.created_at)}
                    </td>
                    <td className="px-3 py-3 font-mono text-xs text-slate-700 whitespace-nowrap">
                      {entry.actor_username || '—'}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <span
                        className={`text-xs font-medium ${
                          entry.action === 'auth.login_failed'
                            ? 'text-red-700'
                            : entry.action.startsWith('member.')
                            ? 'text-blue-700'
                            : 'text-slate-700'
                        }`}
                      >
                        {actionLabel(entry.action)}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-xs text-slate-600">
                      <div className="max-w-[220px] truncate" title={entry.target_name || entry.target_id}>
                        {entry.target_name || entry.target_id || '—'}
                      </div>
                      {entry.target_id && entry.target_name && (
                        <div className="font-mono text-[11px] text-slate-400">{entry.target_id}</div>
                      )}
                    </td>
                    <td className="px-3 py-3 text-xs text-slate-600">
                      <div className="max-w-[260px] break-words">{entry.detail || '—'}</div>
                    </td>
                    <td className="py-3 pl-3 pr-5 font-mono text-xs text-slate-500 whitespace-nowrap">
                      {entry.ip || '—'}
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
              第 {page} / {totalPages} 页，共 {total} 条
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
    </AdminShell>
  );
}
