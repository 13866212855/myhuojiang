'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Search,
  FileText,
  ExternalLink,
  Pencil,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  HardDrive,
  Clock,
  ChevronLeft,
  ChevronRight,
  FolderOpen,
} from 'lucide-react';
import type { AwardRecord, FileValidityStatus } from '@/lib/types';
import { getRecordOverallStatus } from '@/lib/storage';

interface HistoryViewProps {
  records: AwardRecord[];
  loading: boolean;
  onOpenRecord: (record: AwardRecord) => void;
  onEditRecord: (record: AwardRecord) => void;
  onDeleteRecord: (record: AwardRecord) => void;
  onAddNew: () => void;
}

const PAGE_SIZE = 10;

function formatDateTime(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function StatusBadge({ status }: { status: FileValidityStatus }) {
  if (status === 'valid') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 whitespace-nowrap">
        <CheckCircle2 className="h-3.5 w-3.5" />
        文件有效
      </span>
    );
  }
  if (status === 'missing') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-red-700 whitespace-nowrap">
        <AlertTriangle className="h-3.5 w-3.5" />
        文件失效
      </span>
    );
  }
  if (status === 'path_only') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 whitespace-nowrap">
        <HardDrive className="h-3.5 w-3.5" />
        仅路径记录
      </span>
    );
  }
  return <span className="text-xs text-slate-500 whitespace-nowrap">待检测</span>;
}

export default function HistoryView({
  records,
  loading,
  onOpenRecord,
  onEditRecord,
  onDeleteRecord,
  onAddNew,
}: HistoryViewProps) {
  const [keyword, setKeyword] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | FileValidityStatus>('all');
  const [page, setPage] = useState(1);

  useEffect(() => {
    setPage(1);
  }, [keyword, statusFilter]);

  const filtered = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    return [...records]
      .filter((r) => {
        if (kw) {
          const haystack = [
            r.title,
            r.category,
            r.awardLevel,
            r.issuer,
            r.notes,
            (r.tags || []).join(' '),
            (r.files || []).map((f) => `${f.name} ${f.path}`).join(' '),
          ]
            .join(' ')
            .toLowerCase();
          if (!haystack.includes(kw)) return false;
        }
        if (statusFilter !== 'all' && getRecordOverallStatus(r) !== statusFilter) {
          return false;
        }
        return true;
      })
      .sort((a, b) => ((a.updatedAt || '') < (b.updatedAt || '') ? 1 : -1));
  }, [records, keyword, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageItems = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  if (loading) {
    return (
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-40 animate-pulse rounded-xl border border-slate-200 bg-white p-5">
            <div className="h-4 w-2/3 rounded bg-slate-200" />
            <div className="mt-3 h-3 w-1/3 rounded bg-slate-100" />
            <div className="mt-6 h-3 w-full rounded bg-slate-100" />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="搜索我的提交记录（名称、颁发单位、标签、路径...）"
              className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="按状态筛选提交记录"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | FileValidityStatus)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-blue-600 focus:outline-none"
            >
              <option value="all">全部状态</option>
              <option value="valid">文件有效</option>
              <option value="path_only">仅路径记录</option>
              <option value="missing">文件失效</option>
              <option value="unchecked">待检测</option>
            </select>
            <span className="text-xs text-slate-500 tabular-nums whitespace-nowrap">
              共 {filtered.length} 条提交
            </span>
          </div>
        </div>
      </section>

      {filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-white px-6 py-14 text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-500">
            <FolderOpen className="h-6 w-6" />
          </div>
          <h3 className="text-base font-semibold text-slate-900">
            {records.length === 0 ? '您还没有提交过获奖材料' : '没有符合条件的提交记录'}
          </h3>
          <p className="mt-1 max-w-md text-sm text-slate-500">
            {records.length === 0
              ? '点击下方按钮登记您的第一份获奖证书、教研论文或教学案例，提交记录将在这里按时间倒序展示。'
              : '请尝试调整搜索关键词或状态筛选条件。'}
          </p>
          {records.length === 0 && (
            <button
              type="button"
              onClick={onAddNew}
              className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 whitespace-nowrap"
            >
              新增第一份材料
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {pageItems.map((record) => {
              const status = getRecordOverallStatus(record);
              return (
                <article
                  key={record.id}
                  className={`flex flex-col justify-between rounded-xl border bg-white p-5 transition-colors ${
                    status === 'missing'
                      ? 'border-red-200 bg-red-50/30'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="text-sm font-semibold leading-snug text-slate-900">
                        {record.title}
                      </h3>
                      <StatusBadge status={status} />
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                      <span>{record.category}</span>
                      {record.awardLevel && (
                        <>
                          <span aria-hidden="true" className="text-slate-300">·</span>
                          <span className="font-medium text-slate-800">{record.awardLevel}</span>
                        </>
                      )}
                      {record.awardDate && (
                        <>
                          <span aria-hidden="true" className="text-slate-300">·</span>
                          <span className="font-mono tabular-nums">{record.awardDate}</span>
                        </>
                      )}
                    </div>
                    {record.issuer && (
                      <p className="text-xs text-slate-600">颁发单位：{record.issuer}</p>
                    )}
                    {record.tags.length > 0 && (
                      <p className="text-xs text-slate-500">标签：{record.tags.join(' · ')}</p>
                    )}
                    <div className="space-y-1 rounded-lg border border-slate-100 bg-slate-50/80 px-3 py-2">
                      {record.files.slice(0, 2).map((f) => (
                        <div key={f.id} className="flex items-center gap-1.5 text-[11px] text-slate-600">
                          <FileText className="h-3 w-3 shrink-0 text-slate-400" />
                          <span className="truncate font-mono">{f.path || f.name}</span>
                        </div>
                      ))}
                      {record.files.length > 2 && (
                        <p className="text-[11px] text-blue-700">
                          共关联 {record.files.length} 个文件
                        </p>
                      )}
                    </div>
                    {record.notes && (
                      <p className="line-clamp-2 text-xs leading-relaxed text-slate-600">
                        备注：{record.notes}
                      </p>
                    )}
                  </div>

                  <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
                    <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 tabular-nums">
                      <Clock className="h-3 w-3" />
                      更新于 {formatDateTime(record.updatedAt)}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onOpenRecord(record)}
                        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50 whitespace-nowrap"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        查看
                      </button>
                      <button
                        type="button"
                        onClick={() => onEditRecord(record)}
                        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 whitespace-nowrap"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        编辑
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteRecord(record)}
                        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-slate-600 hover:bg-red-50 hover:text-red-700 whitespace-nowrap"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        删除
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3">
              <span className="text-xs text-slate-500 tabular-nums">
                第 {currentPage} / {totalPages} 页，共 {filtered.length} 条
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={currentPage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  上一页
                </button>
                <button
                  type="button"
                  disabled={currentPage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
                >
                  下一页
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
