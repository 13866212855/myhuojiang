'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Menu,
  Plus,
  Search,
  ShieldAlert,
  RotateCcw,
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
  UserCog,
  LogOut,
  ShieldCheck,
  UploadCloud,
  X,
  AlertCircle,
} from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import {
  ActiveView,
  AwardRecord,
  DEFAULT_CATEGORIES,
  FilterState,
  PublicUser,
  SortDirection,
  SortField,
} from '@/lib/types';
import {
  loadLocalAwardsRaw,
  clearLocalAwards,
  deleteAwardRecord,
  verifySingleFile,
  getRecordOverallStatus,
  loadCustomCategories,
  exportAwardsToCSV,
  getFileBlob,
  setStorageScope,
} from '@/lib/storage';
import {
  apiDeleteRecord,
  apiFetchRecords,
  apiLogout,
  apiMe,
  apiSaveRecord,
  ApiError,
} from '@/lib/api-client';
import Sidebar from '@/components/Sidebar';
import AwardTable from '@/components/AwardTable';
import AwardModal from '@/components/AwardModal';
import FilePreviewModal from '@/components/FilePreviewModal';
import StatsView from '@/components/StatsView';
import BackupView from '@/components/BackupView';
import DesktopGuideView from '@/components/DesktopGuideView';
import DeleteConfirmModal from '@/components/DeleteConfirmModal';
import HistoryView from '@/components/HistoryView';
import ProfileModal from '@/components/ProfileModal';

const VIEW_META: Record<ActiveView, { title: string; subtitle: string }> = {
  list: {
    title: '材料台账列表',
    subtitle: '记录每份荣誉证书、教研论文与教学案例的存放位置，双击记录即可快速查看',
  },
  history: {
    title: '我的提交记录',
    subtitle: '按时间倒序查看您提交的每一份获奖材料及其附件状态',
  },
  stats: {
    title: '年份与类型统计',
    subtitle: '按年度、材料分类与获奖等级自动汇总，方便学期考核与职称汇报',
  },
  backup: {
    title: '导出与备份恢复',
    subtitle: '支持导出 Excel (CSV) 表格，以及全量台账 JSON 备份与恢复',
  },
  desktop: {
    title: 'Windows 桌面版源码与打包教程',
    subtitle: '零编程基础三步生成离线 .exe 程序，直接读取电脑 D 盘并调用系统资源管理器',
  },
};

function newId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export default function HomePage() {
  const router = useRouter();
  const prefersReducedMotion = useReducedMotion();

  const [user, setUser] = useState<PublicUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState('');

  const [awards, setAwards] = useState<AwardRecord[]>([]);
  const [scope, setScope] = useState<'mine' | 'all'>('mine');
  const [loading, setLoading] = useState(true);
  const [activeView, setActiveView] = useState<ActiveView>('list');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [customCategories, setCustomCategories] = useState<string[]>([]);

  const [legacyRecords, setLegacyRecords] = useState<AwardRecord[]>([]);
  const [importingLegacy, setImportingLegacy] = useState(false);

  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [profileOpen, setProfileOpen] = useState(false);

  const [filters, setFilters] = useState<FilterState>({
    keyword: '',
    category: '全部',
    year: '全部',
    awardLevel: '全部',
    status: 'all',
  });

  const [sortField, setSortField] = useState<SortField>('awardDate');
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc');

  // 弹窗状态
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<AwardRecord | null>(null);
  const [previewRecord, setPreviewRecord] = useState<AwardRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AwardRecord | null>(null);

  // 失效检测状态
  const [checking, setChecking] = useState(false);
  const [checkReport, setCheckReport] = useState<{
    total: number;
    valid: number;
    pathOnly: number;
    missing: number;
  } | null>(null);

  const showToast = useCallback((type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 4000);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const loadRecords = useCallback(async (targetScope: 'mine' | 'all') => {
    setLoading(true);
    try {
      const res = await apiFetchRecords({ scope: targetScope, pageSize: 1000 });
      setAwards(res.items);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        router.replace('/login');
        return;
      }
      showToast('error', err instanceof Error ? err.message : '加载材料记录失败。');
    } finally {
      setLoading(false);
    }
  }, [router, showToast]);

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const me = await apiMe();
        if (!active) return;
        if (me.must_change_password) {
          router.replace('/login');
          return;
        }
        const currentUser = me.user;
        setUser(currentUser);
        setStorageScope(currentUser.id);
        setCustomCategories(loadCustomCategories());
        setAuthLoading(false);
        await loadRecords('mine');
        if (!active) return;
        try {
          const legacy = await loadLocalAwardsRaw();
          const dismissedKey = `teacher_award_legacy_import_dismissed_${currentUser.id}`;
          const dismissed = localStorage.getItem(dismissedKey) === '1';
          if (legacy.length > 0 && !dismissed) {
            setLegacyRecords(legacy);
          }
        } catch {
          // 忽略本地旧数据读取失败
        }
      } catch (err) {
        if (!active) return;
        if (err instanceof ApiError && (err.status === 401 || err.mustChangePassword)) {
          router.replace('/login');
          return;
        }
        setAuthError(err instanceof Error ? err.message : '无法验证登录状态，请重试。');
        setAuthLoading(false);
      }
    }
    init();
    return () => {
      active = false;
    };
  }, [loadRecords, router]);

  const myAwards = useMemo(() => {
    if (!user) return awards;
    if (scope === 'mine') return awards;
    return awards.filter((r) => r.owner_id === user.id);
  }, [awards, scope, user]);

  // 动态选项列表
  const allCategories = useMemo(() => {
    const fromRecords = awards.map((a) => a.category).filter(Boolean);
    return Array.from(
      new Set([...DEFAULT_CATEGORIES, ...customCategories, ...fromRecords])
    );
  }, [awards, customCategories]);

  const availableYears = useMemo(() => {
    const years = awards
      .map((a) => (a.awardDate && a.awardDate.length >= 4 ? a.awardDate.slice(0, 4) : ''))
      .filter(Boolean);
    return Array.from(new Set(years)).sort((a, b) => b.localeCompare(a));
  }, [awards]);

  const availableLevels = useMemo(() => {
    const levels = awards.map((a) => a.awardLevel.trim()).filter(Boolean);
    return Array.from(new Set(levels)).sort((a, b) => a.localeCompare(b, 'zh-CN'));
  }, [awards]);

  // 搜索筛选与排序后的列表
  const filteredAwards = useMemo(() => {
    const kw = filters.keyword.trim().toLowerCase();

    const list = awards.filter((item) => {
      if (kw) {
        const haystack = [
          item.title,
          item.category,
          item.awardLevel,
          item.issuer,
          item.notes,
          item.tags.join(' '),
          item.files.map((f) => `${f.name} ${f.path}`).join(' '),
          item.owner_name || '',
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(kw)) return false;
      }

      if (filters.category !== '全部' && item.category !== filters.category) {
        return false;
      }

      if (filters.year !== '全部') {
        const itemYear = item.awardDate ? item.awardDate.slice(0, 4) : '';
        if (itemYear !== filters.year) return false;
      }

      if (
        filters.awardLevel !== '全部' &&
        item.awardLevel.trim() !== filters.awardLevel
      ) {
        return false;
      }

      if (filters.status !== 'all') {
        const st = getRecordOverallStatus(item);
        if (st !== filters.status) return false;
      }

      return true;
    });

    return [...list].sort((a, b) => {
      let cmp = 0;
      if (sortField === 'awardDate') {
        cmp = (a.awardDate || '').localeCompare(b.awardDate || '');
      } else if (sortField === 'category') {
        cmp = (a.category || '').localeCompare(b.category || '', 'zh-CN');
      } else if (sortField === 'title') {
        cmp = (a.title || '').localeCompare(b.title || '', 'zh-CN');
      } else {
        cmp = (a.updatedAt || '').localeCompare(b.updatedAt || '');
      }
      return sortDirection === 'asc' ? cmp : -cmp;
    });
  }, [awards, filters, sortField, sortDirection]);

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDirection((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortField(field);
      setSortDirection('desc');
    }
  };

  const collectBlobs = async (record: AwardRecord): Promise<Map<string, Blob>> => {
    const blobs = new Map<string, Blob>();
    for (const file of record.files) {
      try {
        const blob = await getFileBlob(file.id);
        if (blob) blobs.set(file.id, blob);
      } catch {
        // 忽略，按路径记录处理
      }
    }
    return blobs;
  };

  const handleSaveRecord = async (
    record: AwardRecord,
    updatedCats: string[]
  ) => {
    const isEdit = awards.some((item) => item.id === record.id);
    const blobs = await collectBlobs(record);
    const { record: saved } = await apiSaveRecord(record, blobs, isEdit);
    setCustomCategories(updatedCats);
    setAwards((prev) => {
      const idx = prev.findIndex((item) => item.id === saved.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = saved;
        return next;
      }
      return [saved, ...prev];
    });
    showToast('success', isEdit ? '材料记录已更新并保存到服务器。' : '新材料已保存到服务器。');
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    try {
      await apiDeleteRecord(target.id);
      setAwards((prev) => prev.filter((item) => item.id !== target.id));
      setDeleteTarget(null);
      if (user && target.owner_id === user.id) {
        deleteAwardRecord(target.id, target.files.map((f) => f.id)).catch(() => undefined);
      }
      showToast('success', '材料记录已删除。');
    } catch (err) {
      setDeleteTarget(null);
      showToast('error', err instanceof Error ? err.message : '删除失败，请重试。');
    }
  };

  const handleRunBrokenCheck = async () => {
    setChecking(true);
    try {
      const updatedList: AwardRecord[] = [];
      let valid = 0;
      let pathOnly = 0;
      let missing = 0;

      for (const rec of awards) {
        const checkedFiles = await Promise.all(
          rec.files.map((f) => verifySingleFile(f))
        );
        const updatedRec: AwardRecord = { ...rec, files: checkedFiles };
        updatedList.push(updatedRec);
        const status = getRecordOverallStatus(updatedRec);
        if (status === 'valid') valid++;
        else if (status === 'missing') missing++;
        else pathOnly++;

        const changed =
          getRecordOverallStatus(rec) !== status ||
          rec.files.some((f, i) => f.status !== checkedFiles[i].status);
        if (changed) {
          try {
            await apiSaveRecord(updatedRec, new Map(), true);
          } catch {
            // 单个记录状态同步失败不阻塞整体检测
          }
        }
      }

      setAwards(updatedList);
      setCheckReport({
        total: updatedList.length,
        valid,
        pathOnly,
        missing,
      });
    } finally {
      setChecking(false);
    }
  };

  const handleReplaceAll = async (records: AwardRecord[]) => {
    const existingMine = await apiFetchRecords({ scope: 'mine', pageSize: 1000 });
    for (const item of existingMine.items) {
      await apiDeleteRecord(item.id);
    }
    for (const rec of records) {
      const blobs = await collectBlobs(rec);
      const prepared: AwardRecord = { ...rec, id: newId('award') };
      await apiSaveRecord(prepared, blobs, false);
    }
    await loadRecords(scope);
    setCheckReport(null);
  };

  const handleMergeRecords = async (incoming: AwardRecord[]) => {
    const ownById = new Map<string, AwardRecord>();
    for (const r of myAwards) ownById.set(r.id, r);
    for (const rec of incoming) {
      const blobs = await collectBlobs(rec);
      const existing = ownById.get(rec.id);
      if (existing) {
        await apiSaveRecord({ ...rec, id: existing.id }, blobs, true);
      } else {
        await apiSaveRecord({ ...rec, id: newId('award') }, blobs, false);
      }
    }
    await loadRecords(scope);
    setCheckReport(null);
  };

  const handleImportLegacy = async () => {
    if (!user || legacyRecords.length === 0) return;
    setImportingLegacy(true);
    try {
      const existingIds = new Set(myAwards.map((a) => a.id));
      const created: AwardRecord[] = [];
      const failures: string[] = [];
      for (const rec of legacyRecords) {
        const blobs = await collectBlobs(rec);
        const prepared: AwardRecord = existingIds.has(rec.id)
          ? { ...rec, id: newId('award') }
          : rec;
        try {
          const res = await apiSaveRecord(prepared, blobs, false);
          created.push(res.record);
          existingIds.add(res.record.id);
        } catch (err) {
          failures.push(
            `${rec.title}：${err instanceof Error ? err.message : '导入失败'}`
          );
        }
      }
      if (created.length > 0) {
        setAwards((prev) => [...created, ...prev]);
      }
      if (failures.length === 0) {
        await clearLocalAwards();
        setLegacyRecords([]);
        showToast(
          'success',
          `已将浏览器中原有的 ${created.length} 条材料记录导入到您的账号台账。`
        );
      } else {
        showToast(
          'error',
          `成功导入 ${created.length} 条，${failures.length} 条失败（${failures[0]}）`
        );
      }
    } finally {
      setImportingLegacy(false);
    }
  };

  const handleDismissLegacy = () => {
    if (user) {
      try {
        localStorage.setItem(
          `teacher_award_legacy_import_dismissed_${user.id}`,
          '1'
        );
      } catch {
        // 忽略
      }
    }
    setLegacyRecords([]);
  };

  const handleScopeChange = async (nextScope: 'mine' | 'all') => {
    if (nextScope === scope) return;
    setScope(nextScope);
    await loadRecords(nextScope);
  };

  const handleLogout = async () => {
    try {
      await apiLogout();
    } catch {
      // 忽略
    }
    router.replace('/login');
  };

  const resetFilters = () => {
    setFilters({
      keyword: '',
      category: '全部',
      year: '全部',
      awardLevel: '全部',
      status: 'all',
    });
  };

  const hasActiveFilter =
    filters.keyword !== '' ||
    filters.category !== '全部' ||
    filters.year !== '全部' ||
    filters.awardLevel !== '全部' ||
    filters.status !== 'all';

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
        正在验证登录状态...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-700">
            <AlertCircle className="h-6 w-6" />
          </div>
          <h1 className="text-base font-semibold text-slate-900">无法验证登录状态</h1>
          <p className="mt-1 text-sm text-slate-500">{authError || '请重新登录后继续使用。'}</p>
          <div className="mt-5 flex justify-center gap-2">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              重试
            </button>
            <button
              type="button"
              onClick={() => router.replace('/login')}
              className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800"
            >
              重新登录
            </button>
          </div>
        </div>
      </div>
    );
  }

  const isAdmin = user.role === 'admin';

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      {/* 左侧导航栏 */}
      <Sidebar
        activeView={activeView}
        onSelectView={setActiveView}
        awards={myAwards}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      {/* 右侧工作区 */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* 顶部栏（严格三区布局：导航触发 + 标题路径 / 主操作按钮） */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-slate-200 bg-white px-5 py-3.5 lg:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="打开导航菜单"
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <span>教师获奖材料管理</span>
                <span aria-hidden="true">/</span>
                <span className="font-medium text-slate-800">
                  {VIEW_META[activeView].title}
                </span>
              </div>
              <h1 className="truncate text-lg font-bold tracking-tight text-slate-900">
                {VIEW_META[activeView].title}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 sm:gap-3">
            <div className="hidden items-center gap-2 text-xs text-slate-600 md:flex">
              <span className="whitespace-nowrap">
                你好，<strong className="font-semibold text-slate-900">{user.display_name}</strong>
              </span>
              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600 whitespace-nowrap">
                {isAdmin ? '管理员' : '成员'}
              </span>
            </div>
            {isAdmin && (
              <Link
                href="/admin/members"
                className="hidden items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap sm:inline-flex"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>管理后台</span>
              </Link>
            )}
            <button
              type="button"
              onClick={() => setProfileOpen(true)}
              title="账号设置"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              <UserCog className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">账号设置</span>
            </button>
            <button
              type="button"
              onClick={handleLogout}
              title="退出登录"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden xl:inline">退出</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingRecord(null);
                setModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" />
              <span>新增材料</span>
            </button>
          </div>
        </header>

        {/* 主内容区 */}
        <main className="flex-1 p-5 lg:p-8">
          <motion.div
            key={activeView}
            initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="mx-auto max-w-[1280px] space-y-5"
          >
            <p className="text-sm text-slate-600">
              {VIEW_META[activeView].subtitle}
            </p>

            {toast && (
              <div
                className={`flex items-start gap-2 rounded-xl border px-4 py-3 text-sm ${
                  toast.type === 'success'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border-red-200 bg-red-50 text-red-700'
                }`}
              >
                {toast.type === 'success' ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                ) : (
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                )}
                <span className="flex-1">{toast.text}</span>
                <button
                  type="button"
                  onClick={() => setToast(null)}
                  aria-label="关闭提示"
                  className="opacity-60 hover:opacity-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}

            {/* 旧版本地数据迁移提示 */}
            {legacyRecords.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3.5">
                <div className="flex items-start gap-2.5">
                  <UploadCloud className="mt-0.5 h-5 w-5 shrink-0 text-blue-700" />
                  <div className="text-sm text-blue-900">
                    <p className="font-medium">
                      检测到本浏览器中存有旧版本的 {legacyRecords.length} 条本地材料记录
                    </p>
                    <p className="mt-0.5 text-xs text-blue-800">
                      升级为账号体系后，数据需要迁移到服务器才能跨设备访问。点击右侧按钮即可一键导入到您当前账号名下。
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={importingLegacy}
                    onClick={handleImportLegacy}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    {importingLegacy ? '正在导入...' : '导入到我的台账'}
                  </button>
                  <button
                    type="button"
                    disabled={importingLegacy}
                    onClick={handleDismissLegacy}
                    className="rounded-lg border border-blue-200 bg-white px-3 py-2 text-xs font-medium text-blue-800 hover:bg-blue-100 disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    暂不导入
                  </button>
                </div>
              </div>
            )}

            {activeView === 'list' && (
              <>
                {isAdmin && (
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
                      <button
                        type="button"
                        onClick={() => handleScopeChange('mine')}
                        className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                          scope === 'mine'
                            ? 'bg-blue-700 text-white'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        我的记录
                      </button>
                      <button
                        type="button"
                        onClick={() => handleScopeChange('all')}
                        className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                          scope === 'all'
                            ? 'bg-blue-700 text-white'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        全站记录
                      </button>
                    </div>
                    <span className="text-xs text-slate-500">
                      {scope === 'all'
                        ? '当前为管理员全站视图，可查看并管理所有成员的材料记录'
                        : '当前仅显示您本人的材料记录'}
                    </span>
                  </div>
                )}

                {/* 搜索与筛选工具栏 */}
                <section
                  aria-label="搜索与筛选"
                  className="rounded-xl border border-slate-200 bg-white p-4 space-y-3.5"
                >
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
                    {/* 关键词检索 */}
                    <div className="relative flex-1 min-w-[220px]">
                      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        value={filters.keyword}
                        onChange={(e) =>
                          setFilters((f) => ({ ...f, keyword: e.target.value }))
                        }
                        placeholder="搜索材料名称、颁发单位、路径、标签或备注..."
                        className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                      />
                    </div>

                    {/* 下拉筛选项 */}
                    <div className="flex flex-wrap items-center gap-2.5">
                      <select
                        aria-label="按材料类型筛选"
                        value={filters.category}
                        onChange={(e) =>
                          setFilters((f) => ({ ...f, category: e.target.value }))
                        }
                        className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-blue-600 focus:outline-none"
                      >
                        <option value="全部">全部类型</option>
                        {allCategories.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>

                      <select
                        aria-label="按获奖年份筛选"
                        value={filters.year}
                        onChange={(e) =>
                          setFilters((f) => ({ ...f, year: e.target.value }))
                        }
                        className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 tabular-nums focus:border-blue-600 focus:outline-none"
                      >
                        <option value="全部">全部年份</option>
                        {availableYears.map((y) => (
                          <option key={y} value={y}>
                            {y} 年
                          </option>
                        ))}
                      </select>

                      <select
                        aria-label="按奖项等级筛选"
                        value={filters.awardLevel}
                        onChange={(e) =>
                          setFilters((f) => ({
                            ...f,
                            awardLevel: e.target.value,
                          }))
                        }
                        className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-blue-600 focus:outline-none"
                      >
                        <option value="全部">全部等级</option>
                        {availableLevels.map((lvl) => (
                          <option key={lvl} value={lvl}>
                            {lvl}
                          </option>
                        ))}
                      </select>

                      {hasActiveFilter && (
                        <button
                          type="button"
                          onClick={resetFilters}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 whitespace-nowrap shrink-0"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span>重置</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* 第二行：状态分段筛选 + 一键失效检测 + 导出 CSV */}
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
                    <div className="flex flex-wrap items-center gap-3">
                      <div className="inline-flex items-center rounded-lg bg-slate-100 p-1">
                        {[
                          { id: 'all', label: '全部状态' },
                          { id: 'valid', label: '文件有效' },
                          { id: 'path_only', label: '仅路径' },
                          { id: 'missing', label: '已失效' },
                        ].map((tab) => (
                          <button
                            key={tab.id}
                            type="button"
                            onClick={() =>
                              setFilters((f) => ({
                                ...f,
                                status: tab.id as FilterState['status'],
                              }))
                            }
                            className={`rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                              filters.status === tab.id
                                ? 'bg-white text-slate-900 shadow-sm'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            {tab.label}
                          </button>
                        ))}
                      </div>

                      <span className="text-xs text-slate-500 tabular-nums">
                        当前显示 {filteredAwards.length} / {awards.length} 条记录
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={handleRunBrokenCheck}
                        disabled={checking || awards.length === 0}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
                      >
                        <ShieldAlert className="h-3.5 w-3.5 text-amber-700" />
                        <span>{checking ? '检测中...' : '一键失效检测'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => exportAwardsToCSV(filteredAwards)}
                        disabled={filteredAwards.length === 0}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
                      >
                        <FileSpreadsheet className="h-3.5 w-3.5 text-blue-700" />
                        <span>导出当前列表 CSV</span>
                      </button>
                    </div>
                  </div>
                </section>

                {/* 失效检测结果反馈条 */}
                {checkReport && (
                  <div
                    className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
                      checkReport.missing > 0
                        ? 'border-red-200 bg-red-50 text-red-900'
                        : 'border-emerald-200 bg-emerald-50 text-emerald-900'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      {checkReport.missing > 0 ? (
                        <AlertTriangle className="h-4 w-4 shrink-0 text-red-700" />
                      ) : (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
                      )}
                      <span className="tabular-nums">
                        检测完成（共 {checkReport.total} 条）：文件有效{' '}
                        {checkReport.valid} 条 · 仅路径登记{' '}
                        {checkReport.pathOnly} 条 · 失效或缺失{' '}
                        <strong>{checkReport.missing}</strong> 条
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      {checkReport.missing > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setFilters((f) => ({ ...f, status: 'missing' }))
                          }
                          className="text-xs font-semibold underline hover:no-underline whitespace-nowrap shrink-0"
                        >
                          仅查看失效记录
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setCheckReport(null)}
                        className="text-xs text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0"
                      >
                        收起提示
                      </button>
                    </div>
                  </div>
                )}

                {/* 材料台账表格 */}
                <AwardTable
                  records={filteredAwards}
                  loading={loading}
                  sortField={sortField}
                  sortDirection={sortDirection}
                  onSort={handleSort}
                  showOwner={scope === 'all'}
                  onOpenRecord={(rec) => setPreviewRecord(rec)}
                  onEditRecord={(rec) => {
                    setEditingRecord(rec);
                    setModalOpen(true);
                  }}
                  onDeleteRecord={(rec) => setDeleteTarget(rec)}
                  onAddNew={() => {
                    setEditingRecord(null);
                    setModalOpen(true);
                  }}
                />
              </>
            )}

            {activeView === 'history' && (
              <HistoryView
                records={myAwards}
                loading={loading}
                onOpenRecord={(rec) => setPreviewRecord(rec)}
                onEditRecord={(rec) => {
                  setEditingRecord(rec);
                  setModalOpen(true);
                }}
                onDeleteRecord={(rec) => setDeleteTarget(rec)}
                onAddNew={() => {
                  setEditingRecord(null);
                  setModalOpen(true);
                }}
              />
            )}

            {activeView === 'stats' && <StatsView awards={awards} />}

            {activeView === 'backup' && (
              <BackupView
                awards={myAwards}
                onReplaceAll={handleReplaceAll}
                onMergeRecords={handleMergeRecords}
              />
            )}

            {activeView === 'desktop' && <DesktopGuideView />}
          </motion.div>
        </main>
      </div>

      {/* 新增 / 编辑弹窗 */}
      {modalOpen && (
        <AwardModal
          key={editingRecord?.id ?? 'new'}
          isOpen={modalOpen}
          editingRecord={editingRecord}
          categories={allCategories}
          onClose={() => {
            setModalOpen(false);
            setEditingRecord(null);
          }}
          onSave={handleSaveRecord}
        />
      )}

      {/* 打开 / 预览文件弹窗 */}
      {previewRecord && (
        <FilePreviewModal
          key={previewRecord.id}
          record={previewRecord}
          onClose={() => setPreviewRecord(null)}
          onEditRecord={(rec) => {
            setEditingRecord(rec);
            setModalOpen(true);
          }}
        />
      )}

      {/* 删除确认弹窗 */}
      <DeleteConfirmModal
        record={deleteTarget}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />

      {/* 账号设置弹窗 */}
      {profileOpen && (
        <ProfileModal
          user={user}
          onClose={() => setProfileOpen(false)}
          onUpdated={(updated) => {
            setUser(updated);
            setAwards((prev) =>
              prev.map((r) =>
                r.owner_id === updated.id
                  ? { ...r, owner_name: updated.display_name }
                  : r
              )
            );
          }}
          onLoggedOut={() => {
            setProfileOpen(false);
            router.replace('/login');
          }}
        />
      )}
    </div>
  );
}
