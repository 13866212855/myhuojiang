'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Award,
  Users,
  ScrollText,
  ArrowLeft,
  LogOut,
  ShieldAlert,
} from 'lucide-react';
import { apiLogout, apiMe, ApiError } from '@/lib/api-client';
import type { PublicUser } from '@/lib/types';

interface AdminShellProps {
  active: 'members' | 'audit';
  children: React.ReactNode;
}

export default function AdminShell({ active, children }: AdminShellProps) {
  const router = useRouter();
  const [user, setUser] = useState<PublicUser | null>(null);
  const [checking, setChecking] = useState(true);
  const [denied, setDenied] = useState(false);

  useEffect(() => {
    let mounted = true;
    async function check() {
      try {
        const res = await apiMe();
        if (!mounted) return;
        if (res.must_change_password) {
          router.replace('/login');
          return;
        }
        if (res.user.role !== 'admin') {
          setDenied(true);
        } else {
          setUser(res.user);
        }
      } catch (err) {
        if (!mounted) return;
        if (err instanceof ApiError && (err.status === 401 || err.mustChangePassword)) {
          router.replace('/login');
          return;
        }
        setDenied(true);
      } finally {
        if (mounted) setChecking(false);
      }
    }
    check();
    return () => {
      mounted = false;
    };
  }, [router]);

  const handleLogout = async () => {
    try {
      await apiLogout();
    } catch {
      // 忽略
    }
    router.replace('/login');
  };

  if (checking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
        正在验证管理员身份...
      </div>
    );
  }

  if (denied || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-700">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h1 className="text-base font-semibold text-slate-900">无权访问管理后台</h1>
          <p className="mt-1 text-sm text-slate-500">
            当前账号不是管理员账号，或登录状态已失效。
          </p>
          <Link
            href="/"
            className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800"
          >
            <ArrowLeft className="h-4 w-4" />
            返回材料台账
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
        <div className="mx-auto flex w-full max-w-[1280px] items-center justify-between gap-4 px-5 py-3 lg:px-8">
          <div className="flex min-w-0 items-center gap-4">
            <Link href="/" className="flex items-center gap-2 text-slate-900">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-white">
                <Award className="h-4 w-4" />
              </div>
              <span className="hidden text-sm font-bold sm:inline whitespace-nowrap">
                系统管理后台
              </span>
            </Link>
            <nav className="flex items-center gap-1">
              <Link
                href="/admin/members"
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium whitespace-nowrap ${
                  active === 'members'
                    ? 'bg-blue-50 text-blue-700'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Users className="h-4 w-4" />
                成员管理
              </Link>
              <Link
                href="/admin/audit"
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium whitespace-nowrap ${
                  active === 'audit'
                    ? 'bg-blue-50 text-blue-700'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <ScrollText className="h-4 w-4" />
                审计日志
              </Link>
            </nav>
          </div>
          <div className="flex items-center gap-2">
            <span className="hidden text-xs text-slate-500 sm:inline whitespace-nowrap">
              {user.display_name}（{user.username}）
            </span>
            <Link
              href="/"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              返回台账
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              <LogOut className="h-3.5 w-3.5" />
              退出
            </button>
          </div>
        </div>
      </header>
      <main className="flex-1 p-5 lg:p-8">
        <div className="mx-auto max-w-[1280px] space-y-5">{children}</div>
      </main>
    </div>
  );
}
