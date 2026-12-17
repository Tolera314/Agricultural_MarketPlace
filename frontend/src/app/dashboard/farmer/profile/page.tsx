'use client';

import React, { useState, useEffect, useRef } from 'react';
import {
  User,
  MapPin,
  Phone,
  Mail,
  CheckCircle2,
  Menu,
  Loader2,
  Save,
  Camera,
  ShieldCheck,
  Calendar,
  Sprout,
  Lock,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { authFetch, getCachedUserProfile } from '@/lib/auth';
import { onboardingApi } from '@/lib/onboardingApi';
import { farmerApi } from '@/lib/farmerApi';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { useDashboardSidebar } from '@/context/SidebarContext';

const PRODUCT_CATEGORY_OPTIONS = [
  { id: 'vegetables', label: 'Vegetables & Greens' },
  { id: 'fruits', label: 'Fresh Fruits' },
  { id: 'grains', label: 'Grains & Cereals' },
  { id: 'legumes', label: 'Legumes & Pulses' },
  { id: 'coffee', label: 'Coffee & Tea' },
  { id: 'spices', label: 'Spices & Oilseeds' },
  { id: 'dairy', label: 'Dairy & Livestock' },
];

export default function ProfilePage(props: any) {
  const { openSidebar } = useDashboardSidebar();
  const onOpenSidebar = props?.onOpenSidebar || openSidebar;
  const { user, refresh } = useAuth();
  const cachedUser = getCachedUserProfile();
  const avatarInputRef = useRef<HTMLInputElement>(null);

  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [fullName, setFullName] = useState(user?.fullName || cachedUser?.fullName || '');
  const [phone, setPhone] = useState(user?.phone || cachedUser?.phone || '');
  const [email, setEmail] = useState(user?.email || cachedUser?.email || '');
  const [avatarUrl, setAvatarUrl] = useState<string | null>((user as any)?.avatarUrl || null);
  const [createdAt, setCreatedAt] = useState<string | null>(user?.createdAt || null);
  const [farmName, setFarmName] = useState('');
  const [region, setRegion] = useState('');
  const [zone, setZone] = useState('');
  const [woreda, setWoreda] = useState('');
  const [kebele, setKebele] = useState('');
  const [farmAddress, setFarmAddress] = useState('');
  const [farmSizeHectares, setFarmSizeHectares] = useState('');
  const [isOrganic, setIsOrganic] = useState(false);
  const [productCategories, setProductCategories] = useState<string[]>([]);
  const [bio, setBio] = useState('');
  const [specialtiesText, setSpecialtiesText] = useState('');
  const [verificationStatus, setVerificationStatus] = useState<'PENDING' | 'VERIFIED' | 'REJECTED' | 'SUSPENDED' | null>(null);
  const [verificationNote, setVerificationNote] = useState<string | null>(null);
  const [termsVersion, setTermsVersion] = useState<string | null>(null);
  const [termsAcceptedAt, setTermsAcceptedAt] = useState<string | null>(null);

  const loadProfile = async () => {
    setLoadingProfile(true);
    setLoadError(null);
    try {
      const res = await farmerApi.getProfile();
      const prof = res?.data;
      if (prof) {
        setFullName(prof.fullName || '');
        setPhone(prof.phone || '');
        setEmail(prof.email || '');
        if (prof.avatarUrl) setAvatarUrl(prof.avatarUrl);
        if (prof.createdAt) setCreatedAt(prof.createdAt);
        setFarmName(prof.farmName || '');
        setBio(prof.farmDescription || '');
        setRegion(prof.region || '');
        setZone(prof.zone || '');
        setWoreda(prof.woreda || '');
        setKebele(prof.kebele || '');
        setFarmAddress(prof.farmAddress || '');
        setFarmSizeHectares(prof.farmSizeHectares != null ? String(prof.farmSizeHectares) : '');
        setIsOrganic(Boolean(prof.isOrganic));
        setProductCategories(Array.isArray(prof.productCategories) ? prof.productCategories : []);
        if (prof.verificationStatus) setVerificationStatus(prof.verificationStatus);
        setVerificationNote(prof.verificationNote || null);
        setTermsVersion(prof.termsVersion || null);
        setTermsAcceptedAt(prof.termsAcceptedAt || null);
        if (Array.isArray(prof.specialties)) {
          setSpecialtiesText(prof.specialties.join(', '));
        }
        return;
      }
      // Fallback to onboarding status if profile endpoint unavailable
      const fallback = await onboardingApi.getStatus();
      if (fallback.fullName) setFullName(fallback.fullName);
      if (fallback.phone) setPhone(fallback.phone);
      if (fallback.email) setEmail(fallback.email);
      const fp: any = fallback.farmerProfile || {};
      setFarmName(fp.farmName || '');
      setBio(fp.farmDescription || '');
      setRegion(fp.region || '');
      setWoreda(fp.woreda || '');
      if (fp.verificationStatus) setVerificationStatus(fp.verificationStatus);
    } catch (err: any) {
      setLoadError(err?.message || 'Unable to load farm profile from database.');
      if (user || cachedUser) {
        setFullName(user?.fullName || cachedUser?.fullName || '');
        setPhone(user?.phone || cachedUser?.phone || '');
        setEmail(user?.email || cachedUser?.email || '');
      }
    } finally {
      setLoadingProfile(false);
    }
  };

  useEffect(() => {
    loadProfile();
  }, [user]);

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingAvatar(true);
    setSaveError(null);
    try {
      const fd = new FormData();
      fd.append('avatar', file);
      const res = await authFetch('/api/auth/profile/avatar', {
        method: 'POST',
        body: fd,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success) {
        throw new Error(json?.error?.message || 'Failed to upload profile photo.');
      }
      setAvatarUrl(json.data?.avatarUrl || null);
      if (refresh) await refresh().catch(() => {});
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3500);
    } catch (err: any) {
      setSaveError(err?.message || 'Failed to update profile photo.');
    } finally {
      setUploadingAvatar(false);
      e.target.value = '';
    }
  };

  const toggleCategory = (catId: string) => {
    setProductCategories((prev) =>
      prev.includes(catId) ? prev.filter((c) => c !== catId) : [...prev, catId]
    );
  };

  const handleSave = async () => {
    if (!fullName.trim() || fullName.trim().length < 2) {
      setSaveError('Full name must be at least 2 characters.');
      return;
    }
    if (!farmName.trim() || farmName.trim().length < 2) {
      setSaveError('Farm or business name must be at least 2 characters.');
      return;
    }
    if (farmSizeHectares.trim() && (!Number.isFinite(Number(farmSizeHectares)) || Number(farmSizeHectares) <= 0)) {
      setSaveError('Farm size must be a positive number of hectares.');
      return;
    }
    try {
      setSaving(true);
      setSaveError(null);
      setSaveSuccess(false);

      const specialties = specialtiesText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      const res = await farmerApi.updateProfile({
        fullName: fullName.trim(),
        email: email.trim(),
        phone: phone.trim(),
        farmName: farmName.trim(),
        farmDescription: bio.trim(),
        region: region.trim(),
        zone: zone.trim(),
        woreda: woreda.trim(),
        kebele: kebele.trim(),
        farmAddress: farmAddress.trim(),
        ...(farmSizeHectares.trim() ? { farmSizeHectares: Number(farmSizeHectares) } : {}),
        isOrganic,
        productCategories,
        specialties,
      });

      if (res.success) {
        if (refresh) await refresh().catch(() => {});
        setSaveSuccess(true);
        setTimeout(() => setSaveSuccess(false), 4000);
      } else {
        setSaveError(res.error?.message || res.error || 'Failed to save profile changes');
      }
    } catch (err: any) {
      setSaveError(err.message || 'An error occurred while saving profile');
    } finally {
      setSaving(false);
    }
  };

  const specialtiesList = specialtiesText
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  return (
    <div className="flex-1 flex flex-col overflow-hidden bg-[#F4F6F5] dark:bg-[#0B1512]">
      {/* Header */}
      <header className="shrink-0 bg-white dark:bg-[#0D2118] border-b border-gray-100 dark:border-white/5 px-4 sm:px-6 h-16 flex items-center justify-between shadow-sm">
        <div className="flex items-center gap-3">
          <button
            onClick={onOpenSidebar}
            className="lg:hidden p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-white/5 text-gray-500 dark:text-gray-400 transition-colors cursor-pointer"
          >
            <Menu className="w-5 h-5" />
          </button>
          <div>
            <h1 className="text-lg font-extrabold text-[#173F35] dark:text-white flex items-center gap-2">
              <User className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
              Farm Profile & Credentials
            </h1>
            <p className="text-xs text-gray-500 dark:text-gray-400 hidden sm:block">
              Manage public farm details, bio, and producer information
            </p>
          </div>
        </div>

        <button
          onClick={handleSave}
          disabled={saving}
          className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors cursor-pointer shadow-sm flex items-center gap-1.5 disabled:opacity-50"
        >
          {saving ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Save className="w-3.5 h-3.5" />
          )}
          <span>{saveSuccess ? 'Changes Saved!' : saving ? 'Saving...' : 'Save Profile'}</span>
        </button>
      </header>

      {/* Main Content Area */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 max-w-4xl">
        {loadError && (
          <div className="p-3 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 rounded-xl text-xs font-semibold flex items-center justify-between gap-2">
            <span>{loadError}</span>
            <button onClick={loadProfile} className="underline font-bold cursor-pointer">
              Retry
            </button>
          </div>
        )}
        {saveError && (
          <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs font-semibold">
            {saveError}
          </div>
        )}
        {saveSuccess && (
          <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs font-semibold">
            Profile updated successfully and synced with AgriMarket directory.
          </div>
        )}

        {/* Banner Card */}
        <div className="bg-white dark:bg-[#0D2118] rounded-3xl border border-gray-100 dark:border-white/5 shadow-xs overflow-hidden">
          <div className="h-32 bg-gradient-to-r from-emerald-800 to-teal-700 relative">
            <div className="absolute -bottom-10 left-6">
              <div className="w-20 h-20 rounded-2xl border-4 border-white dark:border-[#0D2118] overflow-hidden relative shadow-md bg-emerald-950">
                <UserAvatar
                  name={fullName || 'Farmer'}
                  src={avatarUrl || (user as any)?.avatarUrl}
                  size="xl"
                  className="w-full h-full text-2xl rounded-none"
                />
                <button
                  type="button"
                  onClick={() => avatarInputRef.current?.click()}
                  disabled={uploadingAvatar}
                  className="absolute inset-0 bg-black/45 opacity-0 hover:opacity-100 transition-opacity flex items-center justify-center text-white cursor-pointer"
                  title="Upload or change profile photo"
                >
                  {uploadingAvatar ? <Loader2 className="w-5 h-5 animate-spin" /> : <Camera className="w-5 h-5" />}
                </button>
                <input
                  ref={avatarInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleAvatarUpload}
                  className="hidden"
                />
              </div>
            </div>
            <div className="absolute bottom-3 right-4">
              <button
                type="button"
                onClick={() => avatarInputRef.current?.click()}
                disabled={uploadingAvatar}
                className="px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 backdrop-blur-xs text-white text-[11px] font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>{uploadingAvatar ? 'Uploading...' : 'Change Photo'}</span>
              </button>
            </div>
          </div>
          <div className="pt-12 p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-xl font-black text-gray-800 dark:text-white flex items-center gap-2">
                  {loadingProfile ? 'Loading...' : fullName || 'Producer'}
                  {verificationStatus === 'VERIFIED' && (
                    <CheckCircle2 className="w-5 h-5 text-emerald-500" />
                  )}
                </h2>
                <p className="text-xs text-gray-500 flex flex-wrap items-center gap-2">
                  <span>{farmName || 'Farm profile'} · Registered Producer</span>
                  {createdAt && (
                    <span className="inline-flex items-center gap-1 text-gray-400">
                      <Calendar className="w-3 h-3" />
                      Joined {new Date(createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                    </span>
                  )}
                </p>
              </div>
              <span
                className={`self-start px-3 py-1 rounded-full text-xs font-extrabold ${
                  verificationStatus === 'VERIFIED'
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300'
                    : verificationStatus === 'REJECTED'
                    ? 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300'
                    : 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
                }`}
              >
                {verificationStatus === 'VERIFIED'
                  ? 'Verified Seller'
                  : verificationStatus === 'REJECTED'
                  ? 'Correction Needed'
                  : verificationStatus === 'SUSPENDED'
                  ? 'Suspended'
                  : 'Pending Verification'}
              </span>
            </div>

            {verificationNote && verificationStatus !== 'VERIFIED' && (
              <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/40 text-xs text-amber-800 dark:text-amber-300">
                <strong>Verification Status Note:</strong> {verificationNote}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs text-gray-600 dark:text-gray-300 pt-2 border-t border-gray-100 dark:border-white/5">
              <div className="flex items-center gap-2">
                <MapPin className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  {[region, zone, woreda, kebele].filter(Boolean).join(', ') || 'Location pending'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Phone className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{phone || 'No phone set'}</span>
              </div>
              <div className="flex items-center gap-2">
                <Mail className="w-4 h-4 text-emerald-600 shrink-0" />
                <span className="truncate">{email || 'No email set'}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Profile Inputs */}
        <div className="bg-white dark:bg-[#0D2118] rounded-3xl border border-gray-100 dark:border-white/5 shadow-xs p-6 space-y-5 text-xs">
          <div className="flex items-center justify-between border-b border-gray-100 dark:border-white/5 pb-3">
            <h3 className="font-extrabold text-sm text-gray-800 dark:text-white flex items-center gap-2">
              <Sprout className="w-4 h-4 text-emerald-600" />
              Producer &amp; Farm Information
            </h3>
            <span className="inline-flex items-center gap-1 text-[11px] text-gray-500">
              <Lock className="w-3 h-3 text-emerald-600" />
              Identity documents stay private to reviewers
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="font-bold text-gray-500 mb-1 block">Full Name / Primary Contact</label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g. Abebe Balcha"
                className="w-full p-2.5 rounded-xl border border-gray-200 dark:border-white/10 bg-gray-50 dark:bg-white/5 font-semibold focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="font-bold text-gray-500 mb-1 block">Email Address</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="e.g. abebe.farm@example.com"
                className="w-full p-2.5 rounded-xl border border-gray-200 dark:border-white/10 bg-gray-50 dark:bg-white/5 font-semibold focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="font-bold text-gray-500 mb-1 block">Phone Number</label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="e.g. +251 911 234 567"
                className="w-full p-2.5 rounded-xl border border-gray-200 dark:border-white/10 bg-gray-50 dark:bg-white/5 font-semibold focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="font-bold text-gray-500 mb-1 block">Farm / Business Name</label>
              <input
                type="text"
                value={farmName}
                onChange={(e) => setFarmName(e.target.value)}
                placeholder="e.g. Green Highland Valley Farm"
                className="w-full p-2.5 rounded-xl border border-gray-200 dark:border-white/10 bg-gray-50 dark:bg-white/5 font-semibold focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="font-bold text-gray-500 mb-1 block">Farm Size (Hectares)</label>
              <input
                type="number"
                step="0.1"
                min="0.1"
                value={farmSizeHectares}
                onChange={(e) => setFarmSizeHectares(e.target.value)}
                placeholder="e.g. 2.5"
                className="w-full p-2.5 rounded-xl border border-gray-200 dark:border-white/10 bg-gray-50 dark:bg-white/5 font-semibold focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="font-bold text-gray-500 mb-1 block">Region</label>
              <input
                type="text"
                value={region}
                onChange={(e) => setRegion(e.target.value)}
                placeholder="e.g. Oromia"
                className="w-full p-2.5 rounded-xl border border-gray-200 dark:border-white/10 bg-gray-50 dark:bg-white/5 font-semibold focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="font-bold text-gray-500 mb-1 block">Zone</label>
              <input
                type="text"
                value={zone}
                onChange={(e) => setZone(e.target.value)}
                placeholder="e.g. East Shewa"
                className="w-full p-2.5 rounded-xl border border-gray-200 dark:border-white/10 bg-gray-50 dark:bg-white/5 font-semibold focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="font-bold text-gray-500 mb-1 block">Woreda</label>
              <input
                type="text"
                value={woreda}
                onChange={(e) => setWoreda(e.target.value)}
                placeholder="e.g. Sebeta District"
                className="w-full p-2.5 rounded-xl border border-gray-200 dark:border-white/10 bg-gray-50 dark:bg-white/5 font-semibold focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="font-bold text-gray-500 mb-1 block">Kebele</label>
              <input
                type="text"
                value={kebele}
                onChange={(e) => setKebele(e.target.value)}
                placeholder="e.g. 02 Kebele"
                className="w-full p-2.5 rounded-xl border border-gray-200 dark:border-white/10 bg-gray-50 dark:bg-white/5 font-semibold focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          <div>
            <label className="font-bold text-gray-500 mb-1 block">Farm Location / Physical Address</label>
            <input
              type="text"
              value={farmAddress}
              onChange={(e) => setFarmAddress(e.target.value)}
              placeholder="e.g. KM 14 Mojo Road, Plot 42"
              className="w-full p-2.5 rounded-xl border border-gray-200 dark:border-white/10 bg-gray-50 dark:bg-white/5 font-semibold focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div>
            <label className="font-bold text-gray-500 mb-1 block">Farm Bio &amp; Produce Description</label>
            <textarea
              rows={3}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Describe your soil, harvest seasons, and agricultural methods..."
              className="w-full p-2.5 rounded-xl border border-gray-200 dark:border-white/10 bg-gray-50 dark:bg-white/5 font-medium focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div>
            <label className="font-bold text-gray-500 mb-2 block">Agricultural Product Categories</label>
            <div className="flex flex-wrap gap-2">
              {PRODUCT_CATEGORY_OPTIONS.map((opt) => {
                const active = productCategories.includes(opt.id);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => toggleCategory(opt.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#173F35] text-white border-[#173F35]'
                        : 'bg-gray-50 dark:bg-white/5 text-gray-600 dark:text-gray-300 border-gray-200 dark:border-white/10 hover:border-emerald-400'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <label className="flex items-center gap-2.5 cursor-pointer p-3 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-200/70 dark:border-emerald-800/40">
            <input
              type="checkbox"
              checked={isOrganic}
              onChange={(e) => setIsOrganic(e.target.checked)}
              className="w-4 h-4 accent-emerald-600 rounded"
            />
            <span className="font-bold text-emerald-900 dark:text-emerald-200">
              Organic / Chemical-Free Cultivation Practices
            </span>
          </label>

          <div className="pt-1">
            <label className="font-bold text-gray-500 mb-1 block">Key Crops &amp; Specialties (Comma-separated)</label>
            <input
              type="text"
              value={specialtiesText}
              onChange={(e) => setSpecialtiesText(e.target.value)}
              placeholder="e.g. Tomatoes, Red Onions, Sidama Coffee, Yellow Maize"
              className="w-full p-2.5 rounded-xl border border-gray-200 dark:border-white/10 bg-gray-50 dark:bg-white/5 font-semibold focus:outline-none focus:border-emerald-500 mb-3"
            />

            <div className="flex flex-wrap gap-2">
              {specialtiesList.map((c) => (
                <span
                  key={c}
                  className="px-3 py-1 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300 font-bold border border-emerald-200 dark:border-emerald-800/40"
                >
                  {c}
                </span>
              ))}
            </div>
          </div>

          {termsVersion && (
            <div className="p-3 rounded-xl bg-gray-50 dark:bg-white/5 border border-gray-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px] text-gray-500 dark:text-gray-400">
              <span className="flex items-center gap-1.5 font-semibold">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                Farmer Terms &amp; Declaration Accepted (Version {termsVersion})
              </span>
              {termsAcceptedAt && (
                <span>Recorded {new Date(termsAcceptedAt).toLocaleString()}</span>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
