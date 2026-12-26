'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Settings,
  Shield,
  Save,
  CheckCircle2,
  RefreshCw,
  Percent,
  Truck,
  Building,
  User,
  KeyRound,
  Languages,
  LogOut,
  Camera,
  Loader2,
} from 'lucide-react';
import { adminApi } from '@/lib/adminApi';
import { ActionDialogModal } from '@/components/ui/ActionDialogModal';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import {
  updateUserProfile,
  uploadUserAvatar,
  changeUserPassword,
  validatePasswordStrength,
} from '@/lib/auth';
import { UserAvatar } from '@/components/ui/UserAvatar';

const ROLE_LABELS: Record<string, string> = {
  ADMIN: 'Administrator',
  SUPERADMIN: 'Super Administrator',
  FARMER: 'Farmer',
  BUYER: 'Buyer',
  DELIVERY_WORKER: 'Delivery Worker',
};

export default function AdminSettingsPage() {
  const { user, logoutAll, setUser } = useAuth();
  const { language, setLanguage, t, orderedLanguages, isSavingLanguage } = useLanguage();

  const [data, setData] = useState<{ pricingRules: any[]; platform: any }>({
    pricingRules: [],
    platform: {},
  });
  const [loading, setLoading] = useState(true);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [ruleDialog, setRuleDialog] = useState<{ ruleId: string; currentValue: number; isActive: boolean } | null>(null);

  // Profile form state
  const [profileForm, setProfileForm] = useState({ fullName: '', phone: '', email: '' });
  const [profileSaving, setProfileSaving] = useState(false);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement>(null);

  // Password form state
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [pwSaving, setPwSaving] = useState(false);
  const [signingOutAll, setSigningOutAll] = useState(false);

  useEffect(() => {
    if (user) {
      setProfileForm({
        fullName: user.fullName || '',
        phone: user.phone || '',
        email: user.email || '',
      });
      setAvatarUrl(user.avatarUrl || null);
    }
  }, [user]);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminApi.getSettings();
      setData(res || { pricingRules: [], platform: {} });
    } catch (err: any) {
      console.error('Failed to load settings:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleUpdateRule = (ruleId: string, currentValue: number, isActive: boolean) => {
    setErrorMessage(null);
    setRuleDialog({ ruleId, currentValue, isActive });
  };

  const confirmUpdateRule = async (rawVal: string) => {
    if (!ruleDialog) return;
    const { ruleId, isActive } = ruleDialog;
    const num = parseFloat(rawVal);
    if (isNaN(num) || num < 0) {
      setErrorMessage('Please enter a valid non-negative numeric rate.');
      return;
    }

    setUpdatingId(ruleId);
    setErrorMessage(null);
    try {
      await adminApi.updatePricingRule(ruleId, num, isActive);
      setData((prev) => ({
        ...prev,
        pricingRules: prev.pricingRules.map((r) =>
          r.id === ruleId ? { ...r, value: num } : r
        ),
      }));
      setRuleDialog(null);
      setActionMessage('Platform fee pricing policy successfully updated.');
      setTimeout(() => setActionMessage(null), 3000);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to update rule.');
    } finally {
      setUpdatingId(null);
    }
  };

  // ─── Profile update ─────────────────────────────────────────
  const handleSaveProfile = async () => {
    setErrorMessage(null);
    setActionMessage(null);
    if (profileForm.fullName.trim().length < 2) {
      setErrorMessage('Full name must be at least 2 characters.');
      return;
    }
    setProfileSaving(true);
    try {
      const res = await updateUserProfile({
        fullName: profileForm.fullName.trim(),
        phone: profileForm.phone.trim(),
        email: profileForm.email.trim(),
      });
      if (!res.success) {
        setErrorMessage(res.error || 'Failed to update profile.');
        return;
      }
      const updated = res.data;
      if (updated) {
        setUser(updated);
        setProfileForm({
          fullName: updated.fullName || profileForm.fullName,
          phone: updated.phone || '',
          email: updated.email || '',
        });
      }
      setActionMessage('Administrator profile updated successfully.');
      setTimeout(() => setActionMessage(null), 3000);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to update profile.');
    } finally {
      setProfileSaving(false);
    }
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingAvatar(true);
    setErrorMessage(null);
    setActionMessage(null);
    try {
      const res = await uploadUserAvatar(file);
      if (!res.success) {
        setErrorMessage(res.error || 'Failed to upload profile photo.');
        return;
      }
      const url = res.data?.avatarUrl;
      if (url) setAvatarUrl(url);
      if (res.data) setUser(res.data);
      setActionMessage('Profile photo updated successfully.');
      setTimeout(() => setActionMessage(null), 3000);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to upload profile photo.');
    } finally {
      setUploadingAvatar(false);
      e.target.value = '';
    }
  };

  // ─── Password change ────────────────────────────────────────
  const handleChangePassword = async () => {
    setErrorMessage(null);
    setActionMessage(null);
    if (!pwForm.currentPassword || !pwForm.newPassword) {
      setErrorMessage('Please enter both your current and new password.');
      return;
    }
    const strength = validatePasswordStrength(pwForm.newPassword);
    if (!strength.valid) {
      setErrorMessage('New password must be at least 8 characters and include an uppercase letter, a number, and a symbol.');
      return;
    }
    if (pwForm.newPassword !== pwForm.confirmPassword) {
      setErrorMessage('New password and confirmation do not match.');
      return;
    }
    setPwSaving(true);
    try {
      const res = await changeUserPassword(pwForm.currentPassword, pwForm.newPassword);
      if (!res.success) {
        setErrorMessage(res.error || 'Failed to change password.');
        return;
      }
      setPwForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      setActionMessage(res.message || 'Password updated successfully.');
      setTimeout(() => setActionMessage(null), 3000);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to change password.');
    } finally {
      setPwSaving(false);
    }
  };

  const handleLanguageChange = async (nextLang: string) => {
    setErrorMessage(null);
    const res = await setLanguage(nextLang);
    if (!res.success) {
      setErrorMessage(res.error || t('settings.saveError', 'Could not save preferences. Please try again.'));
    }
  };

  const handleSignOutAll = async () => {
    setSigningOutAll(true);
    try {
      await logoutAll();
    } catch {
      // logoutAll handles errors internally
    } finally {
      setSigningOutAll(false);
    }
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#142E24] dark:text-[#E6F0EB] font-display">
            {t('admin.settings.title', 'Admin Profile, Security & Platform Settings')}
          </h1>
          <p className="text-sm font-medium text-gray-500 dark:text-gray-400 mt-0.5">
            {t('admin.settings.subtitle', 'Manage your administrator account, active sessions, language preference, and operational fee policies')}
          </p>
        </div>

        <button
          onClick={fetchData}
          className="flex items-center gap-2 px-4 py-2 bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-xl text-xs font-semibold text-[#142E24] dark:text-[#E2EAE5] hover:border-[#10B981] transition-all"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>{t('common.refresh', 'Refresh')}</span>
        </button>
      </div>

      {actionMessage && (
        <div className="p-3.5 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold text-emerald-800 dark:text-emerald-300 rounded-xl flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          <span>{actionMessage}</span>
        </div>
      )}

      {errorMessage && (
        <div className="p-3.5 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-700 dark:text-rose-300 rounded-xl flex items-center justify-between gap-2">
          <span>{errorMessage}</span>
          <button type="button" onClick={() => setErrorMessage(null)} className="underline cursor-pointer">{t('common.dismiss', 'Dismiss')}</button>
        </div>
      )}

      {/* SECTION 0: Administrator Profile & Account */}
      <div className="bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl p-6 shadow-sm space-y-5">
        <h2 className="text-base font-bold text-[#142E24] dark:text-[#E6F0EB] font-display flex items-center gap-2">
          <User className="w-4 h-4 text-emerald-600" />
          <span>{t('admin.settings.profileTitle', 'Administrator Profile & Account')}</span>
        </h2>
        <p className="text-xs text-gray-500 dark:text-gray-400">
          {t('admin.settings.profileSub', 'Update permitted personal contact fields. Role privileges are strictly server-controlled.')}
        </p>

        <div className="flex items-center gap-5">
          <div className="relative shrink-0">
            <UserAvatar name={profileForm.fullName || user?.fullName} src={avatarUrl} size="xl" />
            <button
              type="button"
              onClick={() => avatarInputRef.current?.click()}
              disabled={uploadingAvatar}
              className="absolute -bottom-1 -right-1 w-8 h-8 rounded-full bg-[#059669] text-white flex items-center justify-center border-2 border-white dark:border-[#0A2218] hover:bg-[#047857] transition-colors cursor-pointer disabled:opacity-50"
              title="Upload profile photo"
            >
              {uploadingAvatar ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Camera className="w-3.5 h-3.5" />}
            </button>
            <input
              ref={avatarInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={handleAvatarUpload}
            />
          </div>
          <div className="text-xs space-y-1">
            <p className="font-bold text-sm text-[#142E24] dark:text-[#E6F0EB]">{profileForm.fullName || 'Administrator'}</p>
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300 text-[10px] font-bold uppercase tracking-wide">
                {ROLE_LABELS[user?.role || ''] || user?.role || 'Staff'}
              </span>
              <span className="px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 dark:bg-white/10 dark:text-gray-300 text-[10px] font-bold">
                {user?.isVerified ? 'Verified Account' : 'Active Account'}
              </span>
            </div>
            {user?.createdAt && (
              <p className="text-[11px] text-gray-400">
                Member since {new Date(user.createdAt).toLocaleDateString()}
              </p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-[11px] font-bold text-gray-500 dark:text-gray-400 mb-1">Full Name</label>
            <input
              type="text"
              value={profileForm.fullName}
              onChange={(e) => setProfileForm((p) => ({ ...p, fullName: e.target.value }))}
              className="w-full px-3 py-2 text-xs bg-[#F4F7F5] dark:bg-[#0E261D] rounded-xl border border-transparent focus:border-emerald-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-gray-500 dark:text-gray-400 mb-1">Phone Number</label>
            <input
              type="text"
              value={profileForm.phone}
              onChange={(e) => setProfileForm((p) => ({ ...p, phone: e.target.value }))}
              placeholder="+251 9XX XXX XXX"
              className="w-full px-3 py-2 text-xs bg-[#F4F7F5] dark:bg-[#0E261D] rounded-xl border border-transparent focus:border-emerald-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-gray-500 dark:text-gray-400 mb-1">Email Address</label>
            <input
              type="email"
              value={profileForm.email}
              onChange={(e) => setProfileForm((p) => ({ ...p, email: e.target.value }))}
              className="w-full px-3 py-2 text-xs bg-[#F4F7F5] dark:bg-[#0E261D] rounded-xl border border-transparent focus:border-emerald-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            onClick={handleSaveProfile}
            disabled={profileSaving}
            className="flex items-center gap-2 px-4 py-2 bg-[#059669] hover:bg-[#047857] text-white rounded-xl text-xs font-bold transition-all disabled:opacity-50 cursor-pointer"
          >
            {profileSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            <span>{profileSaving ? t('common.saving', 'Saving...') : t('common.save', 'Save Changes')}</span>
          </button>
        </div>
      </div>

      {/* SECTION 1: Security & Sessions */}
      <div className="bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl p-6 shadow-sm space-y-5">
        <h2 className="text-base font-bold text-[#142E24] dark:text-[#E6F0EB] font-display flex items-center gap-2">
          <Shield className="w-4 h-4 text-emerald-600" />
          <span>{t('admin.settings.securityTitle', 'Security & Active Sessions')}</span>
        </h2>
        <p className="text-xs text-gray-500 dark:text-gray-400">
          {t('admin.settings.securitySub', 'Change your password or revoke active login sessions across devices')}
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-[11px] font-bold text-gray-500 dark:text-gray-400 mb-1">Current Password</label>
            <input
              type="password"
              value={pwForm.currentPassword}
              onChange={(e) => setPwForm((p) => ({ ...p, currentPassword: e.target.value }))}
              autoComplete="current-password"
              className="w-full px-3 py-2 text-xs bg-[#F4F7F5] dark:bg-[#0E261D] rounded-xl border border-transparent focus:border-emerald-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-gray-500 dark:text-gray-400 mb-1">New Password</label>
            <input
              type="password"
              value={pwForm.newPassword}
              onChange={(e) => setPwForm((p) => ({ ...p, newPassword: e.target.value }))}
              autoComplete="new-password"
              className="w-full px-3 py-2 text-xs bg-[#F4F7F5] dark:bg-[#0E261D] rounded-xl border border-transparent focus:border-emerald-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-gray-500 dark:text-gray-400 mb-1">Confirm New Password</label>
            <input
              type="password"
              value={pwForm.confirmPassword}
              onChange={(e) => setPwForm((p) => ({ ...p, confirmPassword: e.target.value }))}
              autoComplete="new-password"
              className="w-full px-3 py-2 text-xs bg-[#F4F7F5] dark:bg-[#0E261D] rounded-xl border border-transparent focus:border-emerald-500 focus:outline-none"
            />
          </div>
        </div>
        <p className="text-[10px] text-gray-400">Min. 8 characters with uppercase, number, and symbol.</p>

        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 pt-1">
          <button
            onClick={handleChangePassword}
            disabled={pwSaving}
            className="flex items-center gap-2 px-4 py-2 bg-[#142E24] dark:bg-[#E6F0EB] text-white dark:text-[#0B1512] rounded-xl text-xs font-bold transition-all disabled:opacity-50 cursor-pointer"
          >
            {pwSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <KeyRound className="w-3.5 h-3.5" />}
            <span>{pwSaving ? 'Updating...' : 'Change Password'}</span>
          </button>

          <button
            onClick={handleSignOutAll}
            disabled={signingOutAll}
            className="flex items-center gap-2 px-4 py-2 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 rounded-xl text-xs font-bold hover:bg-rose-100 transition-colors disabled:opacity-50 cursor-pointer"
          >
            {signingOutAll ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <LogOut className="w-3.5 h-3.5" />}
            <span>Sign Out All Devices</span>
          </button>
        </div>
      </div>

      {/* SECTION 2: Dashboard Language */}
      <div className="bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl p-6 shadow-sm space-y-4">
        <h2 className="text-base font-bold text-[#142E24] dark:text-[#E6F0EB] font-display flex items-center gap-2">
          <Languages className="w-4 h-4 text-emerald-600" />
          <span>{t('admin.settings.languageTitle', 'Dashboard Language Preference')}</span>
        </h2>
        <p className="text-xs text-gray-500 dark:text-gray-400">
          {t('admin.settings.languageSub', 'Select the language for your Admin dashboard navigation, headings, and alerts')}
        </p>
        <div className="max-w-xs">
          <select
            aria-label={t('admin.settings.languageTitle', 'Dashboard Language Preference')}
            value={language}
            disabled={isSavingLanguage}
            onChange={(e) => {
              void handleLanguageChange(e.target.value);
            }}
            className="w-full px-3.5 py-2.5 text-xs font-semibold bg-[#F4F7F5] dark:bg-[#0E261D] rounded-xl border border-transparent focus:border-emerald-500 focus:outline-none cursor-pointer disabled:opacity-60"
          >
            {orderedLanguages.map((opt) => (
              <option key={opt.code} value={opt.code}>
                {opt.nativeLabel} ({opt.label})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* SECTION 3: Platform Pricing Rules */}
      <div className="bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl p-6 shadow-sm space-y-4">
        <h2 className="text-base font-bold text-[#142E24] dark:text-[#E6F0EB] font-display flex items-center gap-2">
          <Percent className="w-4 h-4 text-emerald-600" />
          <span>{t('admin.settings.feeRulesTitle', 'Commission & Logistics Fee Rules')}</span>
        </h2>
        <p className="text-xs text-gray-500 dark:text-gray-400">
          Platform fees are applied strictly at checkout computation. Farmer product prices are never overridden.
        </p>

        <div className="divide-y divide-gray-100 dark:divide-[#143427]">
          {data.pricingRules.map((r) => (
            <div key={r.id} className="py-4 flex items-center justify-between gap-4 first:pt-0 last:pb-0">
              <div>
                <p className="font-bold text-sm text-gray-800 dark:text-gray-200">{r.name}</p>
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">{r.description}</p>
                <span className="inline-block mt-1 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300">
                  {r.scope} Scope
                </span>
              </div>

              <div className="flex items-center gap-4">
                <span className="text-base font-bold text-emerald-700 dark:text-emerald-400">
                  {r.type.includes('PERCENTAGE') ? `${r.value}%` : `ETB ${r.value}`}
                </span>

                <button
                  disabled={updatingId === r.id}
                  onClick={() => handleUpdateRule(r.id, r.value, r.isActive)}
                  className="px-3 py-1.5 rounded-xl text-xs font-semibold border border-gray-200 dark:border-[#163D2F] hover:border-emerald-500 transition-colors"
                >
                  Edit Rate
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* SECTION 4: Platform Identity Metadata */}
      <div className="bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl p-6 shadow-sm space-y-4">
        <h2 className="text-base font-bold text-[#142E24] dark:text-[#E6F0EB] font-display flex items-center gap-2">
          <Building className="w-4 h-4 text-emerald-600" />
          <span>{t('admin.settings.generalTitle', 'Platform General Information')}</span>
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div className="p-4 bg-gray-50 dark:bg-[#0C2A1E]/30 rounded-xl border border-gray-100 dark:border-[#143427]">
            <p className="text-gray-400 font-medium">Platform Name</p>
            <p className="font-bold text-gray-800 dark:text-gray-200 text-sm mt-0.5">
              {data.platform?.name || 'AgriMarket Ethiopia'}
            </p>
          </div>

          <div className="p-4 bg-gray-50 dark:bg-[#0C2A1E]/30 rounded-xl border border-gray-100 dark:border-[#143427]">
            <p className="text-gray-400 font-medium">Marketplace Tagline</p>
            <p className="font-semibold text-gray-800 dark:text-gray-200 text-sm mt-0.5">
              {data.platform?.tagline || 'Farmers - Buyers - Better Tomorrow'}
            </p>
          </div>

          <div className="p-4 bg-gray-50 dark:bg-[#0C2A1E]/30 rounded-xl border border-gray-100 dark:border-[#143427]">
            <p className="text-gray-400 font-medium">Supported Languages</p>
            <p className="font-medium text-gray-800 dark:text-gray-200 mt-0.5">
              English, Amharic (አማርኛ), Oromiffa (Afaan Oromoo)
            </p>
          </div>

          <div className="p-4 bg-gray-50 dark:bg-[#0C2A1E]/30 rounded-xl border border-gray-100 dark:border-[#143427]">
            <p className="text-gray-400 font-medium">Operational Support Contact</p>
            <p className="font-medium text-gray-800 dark:text-gray-200 mt-0.5">
              {data.platform?.supportContact || '+251 911 22 33 44'}
            </p>
          </div>
        </div>
      </div>

      <ActionDialogModal
        open={Boolean(ruleDialog)}
        mode="prompt"
        title="Update Pricing Rule Rate"
        description="Enter the numeric percentage rate or fixed ETB fee amount for this pricing rule."
        defaultValue={ruleDialog ? String(ruleDialog.currentValue) : ''}
        placeholder="Enter numeric rate..."
        confirmLabel="Save Rate"
        loading={Boolean(updatingId)}
        onConfirm={confirmUpdateRule}
        onClose={() => setRuleDialog(null)}
      />
    </div>
  );
}
