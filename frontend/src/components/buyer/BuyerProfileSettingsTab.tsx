'use client';

import React from 'react';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { LocationShareWidget } from '@/components/location/LocationShareWidget';
import { LanguageSelector } from '@/components/layout/LanguageSelector';
import { logout, logoutAll } from '@/lib/auth';
import { getLanguageMeta, t, type SupportedLanguage } from '@/lib/i18n';

export interface BuyerProfileSettingsTabProps {
  activeTab: 'profile' | 'settings';
  buyerLanguage: SupportedLanguage;
  user: any;
  userProfile: { fullName: string; phone: string; role: string };
  profileForm: { fullName: string; phone: string; email: string };
  setProfileForm: React.Dispatch<React.SetStateAction<{ fullName: string; phone: string; email: string }>>;
  savingProfile: boolean;
  uploadingAvatar: boolean;
  passwordForm: { currentPassword: string; newPassword: string; confirmPassword: string };
  setPasswordForm: React.Dispatch<React.SetStateAction<{ currentPassword: string; newPassword: string; confirmPassword: string }>>;
  savingPassword: boolean;
  smsUpdates: boolean;
  savingPreferences: boolean;
  isSavingLanguage: boolean;
  onAvatarSelected: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onRemoveAvatar: () => void;
  onSaveProfile: (e: React.FormEvent) => void;
  onChangePassword: (e: React.FormEvent) => void;
  onSmsPreferenceChange: (enabled: boolean) => void;
  onShowNotification: (text: string, type?: 'success' | 'error') => void;
  onRedirectToLogin: () => void;
}

export default function BuyerProfileSettingsTab({
  activeTab,
  buyerLanguage,
  user,
  userProfile,
  profileForm,
  setProfileForm,
  savingProfile,
  uploadingAvatar,
  passwordForm,
  setPasswordForm,
  savingPassword,
  smsUpdates,
  savingPreferences,
  isSavingLanguage,
  onAvatarSelected,
  onRemoveAvatar,
  onSaveProfile,
  onChangePassword,
  onSmsPreferenceChange,
  onShowNotification,
  onRedirectToLogin,
}: BuyerProfileSettingsTabProps) {
  if (activeTab === 'profile') {
    return (
      <div className="space-y-5 max-w-xl mx-auto">
        <div className="bg-white dark:bg-[#0D221A] rounded-2xl border border-[#E5EDE7] dark:border-[#132A20] p-6 space-y-5">
          <div className="flex flex-wrap items-center gap-4">
            <UserAvatar
              name={profileForm.fullName || userProfile.fullName || user?.fullName}
              src={user?.avatarUrl}
              size="xl"
              className="w-16 h-16 text-xl"
            />
            <div className="flex-1 min-w-[180px]">
              <h3 className="font-bold text-base text-[#1E2923] dark:text-white">
                {t(buyerLanguage, 'profile.title')}
              </h3>
              <p className="text-xs text-[#517663] dark:text-[#88B8A0]">
                {t(buyerLanguage, 'profile.subtitle')}
              </p>
              <div className="flex items-center gap-2 mt-2">
                <label className="px-3 py-1 rounded-lg bg-[#EBF2EE] dark:bg-[#11241B] text-[#075C3B] dark:text-[#34D399] text-[11px] font-bold cursor-pointer hover:bg-[#dce9e2]">
                  {uploadingAvatar ? 'Uploading...' : 'Change Photo'}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={onAvatarSelected}
                    disabled={uploadingAvatar}
                    className="hidden"
                  />
                </label>
                {user?.avatarUrl && (
                  <button
                    type="button"
                    onClick={onRemoveAvatar}
                    disabled={uploadingAvatar}
                    className="px-3 py-1 rounded-lg border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 text-[11px] font-semibold cursor-pointer"
                  >
                    Remove
                  </button>
                )}
              </div>
            </div>
          </div>

          <form onSubmit={onSaveProfile} className="space-y-3 text-xs">
            <div>
              <label className="block font-bold text-[#517663] dark:text-[#88B8A0] mb-1">
                {t(buyerLanguage, 'profile.fullName')}
              </label>
              <input
                type="text"
                required
                value={profileForm.fullName}
                onChange={(e) => setProfileForm((p) => ({ ...p, fullName: e.target.value }))}
                className="w-full p-2.5 rounded-xl bg-white dark:bg-[#07130D] border border-[#E5EDE7] dark:border-[#132A20] text-[#1E2923] dark:text-white"
              />
            </div>
            <div>
              <label className="block font-bold text-[#517663] dark:text-[#88B8A0] mb-1">
                {t(buyerLanguage, 'profile.phone')}
              </label>
              <input
                type="tel"
                required
                value={profileForm.phone}
                onChange={(e) => setProfileForm((p) => ({ ...p, phone: e.target.value }))}
                className="w-full p-2.5 rounded-xl bg-white dark:bg-[#07130D] border border-[#E5EDE7] dark:border-[#132A20] text-[#1E2923] dark:text-white"
              />
            </div>
            <div>
              <label className="block font-bold text-[#517663] dark:text-[#88B8A0] mb-1">
                {t(buyerLanguage, 'profile.email')}
              </label>
              <input
                type="email"
                value={profileForm.email}
                onChange={(e) => setProfileForm((p) => ({ ...p, email: e.target.value }))}
                placeholder="you@example.com"
                className="w-full p-2.5 rounded-xl bg-white dark:bg-[#07130D] border border-[#E5EDE7] dark:border-[#132A20] text-[#1E2923] dark:text-white"
              />
            </div>
            <div className="pt-1 flex justify-end">
              <button
                type="submit"
                disabled={savingProfile}
                className="px-4 py-2 rounded-xl bg-[#075C3B] hover:bg-[#05482D] disabled:opacity-60 text-white font-bold text-xs cursor-pointer"
              >
                {savingProfile ? 'Saving...' : t(buyerLanguage, 'profile.saveChanges')}
              </button>
            </div>
          </form>
        </div>

        <div className="bg-white dark:bg-[#0D221A] rounded-2xl border border-[#E5EDE7] dark:border-[#132A20] p-6 space-y-4">
          <h3 className="font-bold text-sm text-[#1E2923] dark:text-white">
            {t(buyerLanguage, 'profile.passwordTitle')}
          </h3>
          <form onSubmit={onChangePassword} className="space-y-3 text-xs">
            <div>
              <label className="block font-bold text-[#517663] dark:text-[#88B8A0] mb-1">
                {t(buyerLanguage, 'profile.currentPassword')}
              </label>
              <input
                type="password"
                value={passwordForm.currentPassword}
                onChange={(e) => setPasswordForm((p) => ({ ...p, currentPassword: e.target.value }))}
                placeholder="Leave blank if Google-only account"
                className="w-full p-2.5 rounded-xl bg-white dark:bg-[#07130D] border border-[#E5EDE7] dark:border-[#132A20] text-[#1E2923] dark:text-white"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-[#517663] dark:text-[#88B8A0] mb-1">
                  {t(buyerLanguage, 'profile.newPassword')}
                </label>
                <input
                  type="password"
                  required
                  value={passwordForm.newPassword}
                  onChange={(e) => setPasswordForm((p) => ({ ...p, newPassword: e.target.value }))}
                  className="w-full p-2.5 rounded-xl bg-white dark:bg-[#07130D] border border-[#E5EDE7] dark:border-[#132A20] text-[#1E2923] dark:text-white"
                />
              </div>
              <div>
                <label className="block font-bold text-[#517663] dark:text-[#88B8A0] mb-1">
                  {t(buyerLanguage, 'profile.confirmPassword')}
                </label>
                <input
                  type="password"
                  required
                  value={passwordForm.confirmPassword}
                  onChange={(e) => setPasswordForm((p) => ({ ...p, confirmPassword: e.target.value }))}
                  className="w-full p-2.5 rounded-xl bg-white dark:bg-[#07130D] border border-[#E5EDE7] dark:border-[#132A20] text-[#1E2923] dark:text-white"
                />
              </div>
            </div>
            <div className="pt-1 flex justify-end">
              <button
                type="submit"
                disabled={savingPassword}
                className="px-4 py-2 rounded-xl bg-[#075C3B] hover:bg-[#05482D] disabled:opacity-60 text-white font-bold text-xs cursor-pointer"
              >
                {savingPassword ? 'Updating...' : t(buyerLanguage, 'profile.updatePassword')}
              </button>
            </div>
          </form>
        </div>

        <div className="bg-white dark:bg-[#0D221A] rounded-2xl border border-[#E5EDE7] dark:border-[#132A20] p-6 space-y-3">
          <h3 className="font-bold text-sm text-[#1E2923] dark:text-white">
            Location Sharing &amp; Consent
          </h3>
          <p className="text-[11px] text-[#517663] dark:text-[#88B8A0]">
            Manage live GPS sharing consent for nearby farmer discovery and delivery handoff accuracy.
          </p>
          <LocationShareWidget variant="card" />
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white dark:bg-[#0D221A] rounded-2xl border border-[#E5EDE7] dark:border-[#132A20] p-6 max-w-xl mx-auto space-y-5">
      <div>
        <h3 className="font-bold text-base text-[#1E2923] dark:text-white">
          {t(buyerLanguage, 'settings.title')}
        </h3>
        <p className="text-[11px] text-[#7A9988] mt-0.5">
          {t(buyerLanguage, 'settings.subtitle')}
        </p>
      </div>

      <div className="space-y-4 text-xs">
        <div className="pb-4 border-b border-[#E5EDE7] dark:border-[#132A20] space-y-2">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="font-bold text-[#1E2923] dark:text-white flex items-center gap-2">
                <span>{t(buyerLanguage, 'settings.languageTitle')}</span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    getLanguageMeta(buyerLanguage).coverage === 'complete'
                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                      : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                  }`}
                >
                  {getLanguageMeta(buyerLanguage).coverage === 'complete'
                    ? t(buyerLanguage, 'settings.languageBadgeComplete')
                    : t(buyerLanguage, 'settings.languageBadgePartial')}
                </span>
              </div>
              <div className="text-[11px] text-[#7A9988]">
                {t(buyerLanguage, 'settings.languageHint')}
              </div>
            </div>
            <LanguageSelector
              variant="select"
              ariaLabel={t(buyerLanguage, 'settings.languageTitle')}
              disabled={savingPreferences || isSavingLanguage}
              onResult={(res) => {
                if (res.success) {
                  onShowNotification(t(res.language, 'settings.saved'));
                } else {
                  onShowNotification(res.error || t(res.language, 'settings.saveError'), 'error');
                }
              }}
            />
          </div>
          {getLanguageMeta(buyerLanguage).notice && (
            <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-[11px] text-amber-800 dark:text-amber-300">
              {getLanguageMeta(buyerLanguage).notice}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 pb-4 border-b border-[#E5EDE7] dark:border-[#132A20]">
          <div>
            <div className="font-bold text-[#1E2923] dark:text-white">
              {t(buyerLanguage, 'settings.smsTitle')}
            </div>
            <div className="text-[11px] text-[#7A9988]">
              {t(buyerLanguage, 'settings.smsDescription')}
            </div>
          </div>
          <input
            type="checkbox"
            checked={smsUpdates}
            disabled={savingPreferences}
            onChange={(e) => onSmsPreferenceChange(e.target.checked)}
            className="w-4 h-4 accent-[#075C3B] cursor-pointer shrink-0"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="font-bold text-[#1E2923] dark:text-white">
              {t(buyerLanguage, 'settings.securityTitle')}
            </div>
            <div className="text-[11px] text-[#7A9988]">
              {t(buyerLanguage, 'settings.securityDescription')}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={async () => {
                await logout();
                onRedirectToLogin();
              }}
              className="px-3.5 py-1.5 rounded-lg bg-red-50 text-red-700 hover:bg-red-100 dark:bg-red-950 dark:text-red-300 text-xs font-bold cursor-pointer"
            >
              {t(buyerLanguage, 'nav.signOut')}
            </button>
            <button
              onClick={async () => {
                await logoutAll();
                onRedirectToLogin();
              }}
              className="px-3.5 py-1.5 rounded-lg border border-red-300 dark:border-red-800 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/50 text-xs font-semibold cursor-pointer"
            >
              {t(buyerLanguage, 'nav.signOutAll')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
