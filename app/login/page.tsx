'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Award, Lock, User, AlertCircle, CheckCircle2, KeyRound } from 'lucide-react';
import { apiChangePassword, apiLogin, apiMe } from '@/lib/api-client';
import type { PublicUser } from '@/lib/types';

type Step = 'checking' | 'login' | 'change-password';

export default function LoginPage() {
  const router = useRouter();
  const [step, setStep] = useState<Step>('checking');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [user, setUser] = useState<PublicUser | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    async function check() {
      try {
        const res = await apiMe();
        if (!active) return;
        if (res.must_change_password) {
          setUser(res.user);
          setStep('change-password');
        } else {
          router.replace('/');
        }
      } catch {
        if (active) setStep('login');
      }
    }
    check();
    return () => {
      active = false;
    };
  }, [router]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    const cleanUsername = username.trim();
    if (!cleanUsername || !password) {
      setErrorMsg('请输入用户名和密码。');
      return;
    }
    setLoading(true);
    try {
      const res = await apiLogin(cleanUsername, password);
      if (res.must_change_password) {
        setUser(res.user);
        setOldPassword(password);
        setPassword('');
        setStep('change-password');
      } else {
        router.replace('/');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '登录失败，请重试。');
    } finally {
      setLoading(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!oldPassword) {
      setErrorMsg('请输入当前使用的初始密码。');
      return;
    }
    if (newPassword.length < 8) {
      setErrorMsg('新密码至少需要 8 位字符。');
      return;
    }
    if (!/[A-Za-z]/.test(newPassword) || !/\d/.test(newPassword)) {
      setErrorMsg('新密码必须同时包含字母和数字。');
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMsg('两次输入的新密码不一致。');
      return;
    }
    if (newPassword === oldPassword) {
      setErrorMsg('新密码不能与初始密码相同。');
      return;
    }
    setLoading(true);
    try {
      await apiChangePassword(oldPassword, newPassword);
      router.replace('/');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '修改密码失败，请重试。');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-blue-700 text-white shadow-sm">
            <Award className="h-6 w-6" />
          </div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">
            教师获奖材料管理系统
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            登录后管理您的获奖证书、教研论文与教学案例台账
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          {step === 'checking' && (
            <div className="py-10 text-center text-sm text-slate-500">
              正在检查登录状态...
            </div>
          )}

          {step === 'login' && (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">账号登录</h2>
                <p className="mt-1 text-xs text-slate-500">
                  请使用管理员分配的账号登录；首次登录或密码被重置后需修改初始密码。
                </p>
              </div>

              {errorMsg && (
                <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <div>
                <label htmlFor="login-username" className="mb-1.5 block text-sm font-medium text-slate-800">
                  用户名
                </label>
                <div className="relative">
                  <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="login-username"
                    type="text"
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="请输入用户名"
                    className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="login-password" className="mb-1.5 block text-sm font-medium text-slate-800">
                  密码
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="login-password"
                    type="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="请输入密码"
                    className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50"
              >
                {loading ? '登录中...' : '登录'}
              </button>
            </form>
          )}

          {step === 'change-password' && (
            <form onSubmit={handleChangePassword} className="space-y-4">
              <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900">
                <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <div>
                  <p className="font-medium">
                    {user ? `${user.display_name}（${user.username}）` : '当前账号'}，请先修改初始密码
                  </p>
                  <p className="mt-0.5 text-xs text-amber-800">
                    为保障账号安全，首次登录或密码被管理员重置后，必须设置自己的新密码后才能进入系统。
                  </p>
                </div>
              </div>

              {errorMsg && (
                <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <div>
                <label htmlFor="cp-old" className="mb-1.5 block text-sm font-medium text-slate-800">
                  初始密码 / 当前密码
                </label>
                <input
                  id="cp-old"
                  type="password"
                  autoComplete="current-password"
                  value={oldPassword}
                  onChange={(e) => setOldPassword(e.target.value)}
                  placeholder="请输入初始密码"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
              </div>

              <div>
                <label htmlFor="cp-new" className="mb-1.5 block text-sm font-medium text-slate-800">
                  新密码
                </label>
                <input
                  id="cp-new"
                  type="password"
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="至少 8 位，需同时包含字母和数字"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
              </div>

              <div>
                <label htmlFor="cp-confirm" className="mb-1.5 block text-sm font-medium text-slate-800">
                  确认新密码
                </label>
                <input
                  id="cp-confirm"
                  type="password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="请再次输入新密码"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50"
              >
                {loading ? '提交中...' : '设置新密码并进入系统'}
              </button>
              <p className="flex items-center gap-1.5 text-xs text-slate-500">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                <span>密码使用加盐哈希加密存储，管理员也无法查看您的明文密码。</span>
              </p>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
