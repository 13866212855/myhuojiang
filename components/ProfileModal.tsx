'use client';

import React, { useState } from 'react';
import { X, UserCog, KeyRound, LogOut, AlertCircle, CheckCircle2 } from 'lucide-react';
import type { PublicUser } from '@/lib/types';
import {
  apiChangePassword,
  apiLogout,
  apiLogoutAll,
  apiUpdateProfile,
} from '@/lib/api-client';

interface ProfileModalProps {
  user: PublicUser;
  onClose: () => void;
  onUpdated: (user: PublicUser) => void;
  onLoggedOut: () => void;
}

export default function ProfileModal({
  user,
  onClose,
  onUpdated,
  onLoggedOut,
}: ProfileModalProps) {
  const [displayName, setDisplayName] = useState(user.display_name);
  const [department, setDepartment] = useState(user.department || '');
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    const cleanName = displayName.trim();
    if (!cleanName) {
      setNotice({ type: 'error', text: '显示名称不能为空。' });
      return;
    }
    setSavingProfile(true);
    try {
      const res = await apiUpdateProfile({
        display_name: cleanName,
        department: department.trim(),
      });
      onUpdated(res.user);
      setNotice({ type: 'success', text: '个人资料已更新。' });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : '更新失败，请重试。',
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    if (!oldPassword) {
      setNotice({ type: 'error', text: '请输入当前密码。' });
      return;
    }
    if (newPassword.length < 8 || !/[A-Za-z]/.test(newPassword) || !/\d/.test(newPassword)) {
      setNotice({ type: 'error', text: '新密码至少 8 位，且必须同时包含字母和数字。' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setNotice({ type: 'error', text: '两次输入的新密码不一致。' });
      return;
    }
    setSavingPassword(true);
    try {
      await apiChangePassword(oldPassword, newPassword);
      setOldPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setNotice({ type: 'success', text: '密码已修改，其他设备上的登录已自动失效。' });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : '修改密码失败，请重试。',
      });
    } finally {
      setSavingPassword(false);
    }
  };

  const handleLogout = async () => {
    try {
      await apiLogout();
    } catch {
      // 忽略
    }
    onLoggedOut();
  };

  const handleLogoutAll = async () => {
    try {
      await apiLogoutAll();
    } catch {
      // 忽略
    }
    onLoggedOut();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-modal-title"
    >
      <div className="my-auto w-full max-w-lg overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2">
            <UserCog className="h-5 w-5 text-blue-700" />
            <h2 id="profile-modal-title" className="text-lg font-semibold text-slate-900">
              账号设置
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭账号设置"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="max-h-[80vh] space-y-6 overflow-y-auto p-6">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
            <span>
              用户名：<span className="font-mono text-slate-800">{user.username}</span>
            </span>
            <span>
              角色：<span className="text-slate-800">{user.role === 'admin' ? '管理员' : '普通成员'}</span>
            </span>
          </div>

          {notice && (
            <div
              className={`flex items-start gap-2 rounded-lg border px-3.5 py-2.5 text-sm ${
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
              <span>{notice.text}</span>
            </div>
          )}

          <form onSubmit={handleSaveProfile} className="space-y-4">
            <h3 className="text-sm font-semibold text-slate-900">个人资料</h3>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="profile-name" className="mb-1.5 block text-sm font-medium text-slate-800">
                  显示名称
                </label>
                <input
                  id="profile-name"
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
              </div>
              <div>
                <label htmlFor="profile-dept" className="mb-1.5 block text-sm font-medium text-slate-800">
                  科室 / 教研组
                </label>
                <input
                  id="profile-dept"
                  type="text"
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  placeholder="例如：信息科技教研组"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={savingProfile}
              className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50"
            >
              {savingProfile ? '保存中...' : '保存资料'}
            </button>
          </form>

          <form onSubmit={handleChangePassword} className="space-y-4 border-t border-slate-200 pt-5">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <KeyRound className="h-4 w-4 text-blue-700" />
              <h3>修改密码</h3>
            </div>
            <div>
              <label htmlFor="profile-old-pwd" className="mb-1.5 block text-sm font-medium text-slate-800">
                当前密码
              </label>
              <input
                id="profile-old-pwd"
                type="password"
                autoComplete="current-password"
                value={oldPassword}
                onChange={(e) => setOldPassword(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="profile-new-pwd" className="mb-1.5 block text-sm font-medium text-slate-800">
                  新密码
                </label>
                <input
                  id="profile-new-pwd"
                  type="password"
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="至少 8 位，含字母和数字"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
              </div>
              <div>
                <label htmlFor="profile-confirm-pwd" className="mb-1.5 block text-sm font-medium text-slate-800">
                  确认新密码
                </label>
                <input
                  id="profile-confirm-pwd"
                  type="password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={savingPassword}
              className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {savingPassword ? '提交中...' : '修改密码'}
            </button>
          </form>

          <div className="space-y-2.5 border-t border-slate-200 pt-5">
            <h3 className="text-sm font-semibold text-slate-900">登录与退出</h3>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                <LogOut className="h-4 w-4" />
                <span>退出登录</span>
              </button>
              <button
                type="button"
                onClick={handleLogoutAll}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3.5 py-2 text-sm font-medium text-red-700 hover:bg-red-50"
              >
                <LogOut className="h-4 w-4" />
                <span>退出所有设备</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
