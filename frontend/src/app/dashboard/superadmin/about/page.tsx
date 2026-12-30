'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshCw, Save, Plus, Trash2, GripVertical, Images, ImagePlus, User, Link2 } from 'lucide-react';
import { superadminApi, type AboutContent, type AboutTeamMember } from '@/lib/superadminApi';
import { MediaPickerDrawer } from '@/components/shared/MediaPickerDrawer';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function newMember(): AboutTeamMember {
  return {
    id: crypto.randomUUID(),
    name: '',
    title: '',
    imageUrl: null,
    bio: '',
    order: 0,
  };
}

function StatusBanner({ type, msg }: { type: 'success' | 'error'; msg: string }) {
  return (
    <div
      className={`fixed top-4 right-4 z-50 flex items-center gap-2 px-4 py-3 rounded-xl shadow-lg text-sm font-semibold transition-all
        ${type === 'success'
          ? 'bg-emerald-50 text-emerald-800 border border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
          : 'bg-red-50 text-red-800 border border-red-200 dark:bg-red-950/60 dark:text-red-300 dark:border-red-800'
        }`}
    >
      {type === 'success' ? '✓' : '✕'} {msg}
    </div>
  );
}

// ─── Main page ────────────────────────────────────────────────────────────────

export default function SuperadminAboutPage() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);
  const bannerTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [pickerTarget, setPickerTarget] = useState<
    | { kind: 'hero' }
    | { kind: 'member'; id: string; name: string }
    | null
  >(null);
  const [urlOverridesOpen, setUrlOverridesOpen] = useState<Record<string, boolean>>({});

  const [form, setForm] = useState<AboutContent>({
    headline: '',
    description: '',
    mission: '',
    vision: '',
    heroImageUrl: null,
    teamMembers: [],
    updatedAt: '',
  });

  const showBanner = useCallback((type: 'success' | 'error', msg: string) => {
    setBanner({ type, msg });
    if (bannerTimer.current) clearTimeout(bannerTimer.current);
    bannerTimer.current = setTimeout(() => setBanner(null), 4000);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await superadminApi.getAbout();
      setForm(data);
    } catch (err: unknown) {
      showBanner('error', (err as Error).message || 'Failed to load about content.');
    } finally {
      setLoading(false);
    }
  }, [showBanner]);

  useEffect(() => { void load(); }, [load]);

  async function save() {
    setSaving(true);
    try {
      const updated = await superadminApi.updateAbout({
        headline: form.headline,
        description: form.description,
        mission: form.mission,
        vision: form.vision,
        heroImageUrl: form.heroImageUrl || null,
        teamMembers: form.teamMembers.map((m, i) => ({ ...m, order: i })),
      });
      setForm(updated);
      showBanner('success', 'About page saved successfully.');
    } catch (err: unknown) {
      showBanner('error', (err as Error).message || 'Save failed.');
    } finally {
      setSaving(false);
    }
  }

  function updateMember(id: string, patch: Partial<AboutTeamMember>) {
    setForm((f) => ({
      ...f,
      teamMembers: f.teamMembers.map((m) => (m.id === id ? { ...m, ...patch } : m)),
    }));
  }

  function removeMember(id: string) {
    setForm((f) => ({ ...f, teamMembers: f.teamMembers.filter((m) => m.id !== id) }));
  }

  function addMember() {
    setForm((f) => ({
      ...f,
      teamMembers: [...f.teamMembers, { ...newMember(), order: f.teamMembers.length }],
    }));
  }

  function moveMember(idx: number, dir: -1 | 1) {
    setForm((f) => {
      const arr = [...f.teamMembers];
      const target = idx + dir;
      if (target < 0 || target >= arr.length) return f;
      [arr[idx], arr[target]] = [arr[target], arr[idx]];
      return { ...f, teamMembers: arr };
    });
  }

  if (loading) {
    return (
      <div className="p-6 max-w-4xl mx-auto">
        <div className="animate-pulse space-y-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-14 rounded-xl bg-slate-100 dark:bg-slate-800" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 max-w-4xl mx-auto w-full">
      {banner && <StatusBanner type={banner.type} msg={banner.msg} />}

      {/* ── Page header ── */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-extrabold text-[#11382B] dark:text-[#E8F7EE]">
            About Page Editor
          </h1>
          <p className="text-sm text-[#517663] dark:text-[#88B8A0] mt-1">
            Edit the public About page — headline, description, mission, vision, and team members.
            {form.updatedAt && (
              <span className="ml-2 text-xs opacity-70">
                Last saved: {new Date(form.updatedAt).toLocaleString()}
              </span>
            )}
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={load}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#E2EAE5] dark:border-[#1E3A2F] text-xs font-semibold text-[#517663] dark:text-[#88B8A0] hover:bg-slate-50 dark:hover:bg-[#11221C] transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Reload
          </button>
          <button
            onClick={save}
            disabled={saving}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#075C3B] hover:bg-[#05482E] dark:bg-[#10B981] dark:hover:bg-[#059669] text-white dark:text-[#032216] text-xs font-bold disabled:opacity-60 transition-colors"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Saving…' : 'Save Changes'}
          </button>
        </div>
      </div>

      {/* ── Company text ── */}
      <section className="bg-white dark:bg-[#11221C] border border-[#E2EAE5] dark:border-[#1E3A2F] rounded-2xl p-5 mb-5 space-y-4">
        <h2 className="text-sm font-bold text-[#11382B] dark:text-[#C8E6D4] uppercase tracking-wide">
          Company Overview
        </h2>

        <label className="block">
          <span className="text-xs font-semibold text-[#517663] dark:text-[#88B8A0]">Headline</span>
          <input
            type="text"
            value={form.headline}
            onChange={(e) => setForm((f) => ({ ...f, headline: e.target.value }))}
            className="mt-1 w-full rounded-lg border border-[#E2EAE5] dark:border-[#1E3A2F] bg-[#F9FBF9] dark:bg-[#0A1A11] px-3 py-2 text-sm text-[#1A2E22] dark:text-[#E8F7EE] focus:outline-none focus:ring-2 focus:ring-[#075C3B]/30"
            placeholder="AgriMarket Ethiopia"
          />
        </label>

        <label className="block">
          <span className="text-xs font-semibold text-[#517663] dark:text-[#88B8A0]">Description</span>
          <textarea
            value={form.description}
            onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
            rows={3}
            className="mt-1 w-full rounded-lg border border-[#E2EAE5] dark:border-[#1E3A2F] bg-[#F9FBF9] dark:bg-[#0A1A11] px-3 py-2 text-sm text-[#1A2E22] dark:text-[#E8F7EE] focus:outline-none focus:ring-2 focus:ring-[#075C3B]/30 resize-none"
            placeholder="A short description shown at the top of the About page…"
          />
        </label>

        <label className="block">
          <span className="text-xs font-semibold text-[#517663] dark:text-[#88B8A0]">Mission</span>
          <textarea
            value={form.mission}
            onChange={(e) => setForm((f) => ({ ...f, mission: e.target.value }))}
            rows={3}
            className="mt-1 w-full rounded-lg border border-[#E2EAE5] dark:border-[#1E3A2F] bg-[#F9FBF9] dark:bg-[#0A1A11] px-3 py-2 text-sm text-[#1A2E22] dark:text-[#E8F7EE] focus:outline-none focus:ring-2 focus:ring-[#075C3B]/30 resize-none"
            placeholder="Our mission statement…"
          />
        </label>

        <label className="block">
          <span className="text-xs font-semibold text-[#517663] dark:text-[#88B8A0]">Vision</span>
          <textarea
            value={form.vision}
            onChange={(e) => setForm((f) => ({ ...f, vision: e.target.value }))}
            rows={3}
            className="mt-1 w-full rounded-lg border border-[#E2EAE5] dark:border-[#1E3A2F] bg-[#F9FBF9] dark:bg-[#0A1A11] px-3 py-2 text-sm text-[#1A2E22] dark:text-[#E8F7EE] focus:outline-none focus:ring-2 focus:ring-[#075C3B]/30 resize-none"
            placeholder="Our vision for the future…"
          />
        </label>

        {/* Hero / Feature Banner Media Picker */}
        <div>
          <span className="block text-xs font-semibold text-[#517663] dark:text-[#88B8A0] mb-1.5">
            About Banner Image (optional)
          </span>
          <div className="flex flex-col sm:flex-row sm:items-center gap-4 p-3.5 rounded-xl border border-[#E2EAE5] dark:border-[#1E3A2F] bg-[#F9FBF9] dark:bg-[#0A1A11]">
            <div className="w-full sm:w-44 h-24 rounded-xl overflow-hidden bg-[#EBF7F0] dark:bg-[#0F2C1D] border border-[#DCE7E0] dark:border-[#1E3A2F] flex items-center justify-center shrink-0">
              {form.heroImageUrl ? (
                <img
                  src={form.heroImageUrl}
                  alt={form.headline || 'About banner preview'}
                  className="w-full h-full object-cover"
                />
              ) : (
                <ImagePlus className="w-7 h-7 text-[#075C3B]/40 dark:text-[#34D399]/40" />
              )}
            </div>
            <div className="flex-1 min-w-0 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPickerTarget({ kind: 'hero' })}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#075C3B] hover:bg-[#05482E] dark:bg-[#10B981] dark:hover:bg-[#059669] text-white dark:text-[#032216] text-xs font-bold transition-colors cursor-pointer"
                >
                  <Images className="w-3.5 h-3.5" />
                  <span>{form.heroImageUrl ? 'Change Banner Image' : 'Choose or Upload Image'}</span>
                </button>
                {form.heroImageUrl && (
                  <button
                    type="button"
                    onClick={() => setForm((f) => ({ ...f, heroImageUrl: null }))}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-rose-200 dark:border-rose-900/50 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-xs font-semibold cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Remove</span>
                  </button>
                )}
              </div>
              <p className="text-[11px] text-[#517663] dark:text-[#88B8A0]">
                Browse existing Cloudinary images or upload a new banner directly from your device.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ── Team members ── */}
      <section className="bg-white dark:bg-[#11221C] border border-[#E2EAE5] dark:border-[#1E3A2F] rounded-2xl p-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-sm font-bold text-[#11382B] dark:text-[#C8E6D4] uppercase tracking-wide">
            Team Members ({form.teamMembers.length})
          </h2>
          <button
            onClick={addMember}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#EBF7F0] dark:bg-[#0F2C1D] text-[#075C3B] dark:text-[#34D399] text-xs font-bold hover:bg-[#D1FAE5] dark:hover:bg-[#163327] transition-colors border border-[#A7F3D0]/50 dark:border-[#065F46]"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Member
          </button>
        </div>

        {form.teamMembers.length === 0 && (
          <div className="text-center py-8 text-sm text-[#7A9988] dark:text-[#4A7A62]">
            No team members yet. Click "Add Member" to get started.
          </div>
        )}

        <div className="space-y-4">
          {form.teamMembers.map((member, idx) => (
            <div
              key={member.id}
              className="border border-[#E2EAE5] dark:border-[#1E3A2F] rounded-xl p-4 bg-[#F9FBF9] dark:bg-[#0A1A11]"
            >
              <div className="flex items-start gap-3">
                {/* Avatar preview */}
                <div className="flex-shrink-0">
                  {member.imageUrl ? (
                    <img
                      src={member.imageUrl}
                      alt={member.name}
                      className="w-14 h-14 rounded-full object-cover border-2 border-[#E2EAE5] dark:border-[#1E3A2F]"
                    />
                  ) : (
                    <div className="w-14 h-14 rounded-full bg-[#EBF7F0] dark:bg-[#0F2C1D] flex items-center justify-center border-2 border-[#E2EAE5] dark:border-[#1E3A2F]">
                      <User className="w-6 h-6 text-[#075C3B]/40 dark:text-[#34D399]/40" />
                    </div>
                  )}
                </div>

                {/* Fields */}
                <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block">
                    <span className="text-xs font-semibold text-[#517663] dark:text-[#88B8A0]">Full Name *</span>
                    <input
                      type="text"
                      value={member.name}
                      onChange={(e) => updateMember(member.id, { name: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-[#E2EAE5] dark:border-[#1E3A2F] bg-white dark:bg-[#111F17] px-3 py-2 text-sm text-[#1A2E22] dark:text-[#E8F7EE] focus:outline-none focus:ring-2 focus:ring-[#075C3B]/30"
                      placeholder="Abebe Kebede"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-semibold text-[#517663] dark:text-[#88B8A0]">Title *</span>
                    <input
                      type="text"
                      value={member.title}
                      onChange={(e) => updateMember(member.id, { title: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-[#E2EAE5] dark:border-[#1E3A2F] bg-white dark:bg-[#111F17] px-3 py-2 text-sm text-[#1A2E22] dark:text-[#E8F7EE] focus:outline-none focus:ring-2 focus:ring-[#075C3B]/30"
                      placeholder="CEO & Co-founder"
                    />
                  </label>
                  <div className="sm:col-span-2">
                    <span className="block text-xs font-semibold text-[#517663] dark:text-[#88B8A0] mb-1.5">
                      Profile Photo
                    </span>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() =>
                          setPickerTarget({
                            kind: 'member',
                            id: member.id,
                            name: member.name || 'Team Member',
                          })
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#075C3B] hover:bg-[#05482E] dark:bg-[#10B981] dark:hover:bg-[#059669] text-white dark:text-[#032216] text-xs font-bold transition-colors cursor-pointer"
                      >
                        <Images className="w-3.5 h-3.5" />
                        <span>{member.imageUrl ? 'Change Photo' : 'Choose or Upload Photo'}</span>
                      </button>

                      {member.imageUrl && (
                        <button
                          type="button"
                          onClick={() => updateMember(member.id, { imageUrl: null })}
                          className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border border-rose-200 dark:border-rose-900/50 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-xs font-semibold cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Remove</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          setUrlOverridesOpen((prev) => ({
                            ...prev,
                            [member.id]: !prev[member.id],
                          }))
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border border-[#E2EAE5] dark:border-[#1E3A2F] text-[11px] font-semibold text-[#517663] dark:text-[#88B8A0] hover:bg-white dark:hover:bg-[#11221C] cursor-pointer"
                      >
                        <Link2 className="w-3.5 h-3.5" />
                        <span>{urlOverridesOpen[member.id] ? 'Hide URL' : 'Paste URL'}</span>
                      </button>
                    </div>

                    {urlOverridesOpen[member.id] && (
                      <input
                        type="url"
                        value={member.imageUrl ?? ''}
                        onChange={(e) => updateMember(member.id, { imageUrl: e.target.value || null })}
                        className="mt-2 w-full rounded-lg border border-[#E2EAE5] dark:border-[#1E3A2F] bg-white dark:bg-[#111F17] px-3 py-2 text-xs text-[#1A2E22] dark:text-[#E8F7EE] focus:outline-none focus:ring-2 focus:ring-[#075C3B]/30"
                        placeholder="https://res.cloudinary.com/…"
                      />
                    )}
                  </div>
                  <label className="block sm:col-span-2">
                    <span className="text-xs font-semibold text-[#517663] dark:text-[#88B8A0]">Bio (optional)</span>
                    <textarea
                      value={member.bio ?? ''}
                      onChange={(e) => updateMember(member.id, { bio: e.target.value || null })}
                      rows={2}
                      className="mt-1 w-full rounded-lg border border-[#E2EAE5] dark:border-[#1E3A2F] bg-white dark:bg-[#111F17] px-3 py-2 text-sm text-[#1A2E22] dark:text-[#E8F7EE] focus:outline-none focus:ring-2 focus:ring-[#075C3B]/30 resize-none"
                      placeholder="Short biography…"
                    />
                  </label>
                </div>

                {/* Actions */}
                <div className="flex flex-col gap-1 flex-shrink-0">
                  <button
                    onClick={() => moveMember(idx, -1)}
                    disabled={idx === 0}
                    className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-[#1A2E22] disabled:opacity-30 transition-colors"
                    title="Move up"
                  >
                    <GripVertical className="w-4 h-4 text-[#7A9988] rotate-90" />
                  </button>
                  <button
                    onClick={() => moveMember(idx, 1)}
                    disabled={idx === form.teamMembers.length - 1}
                    className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-[#1A2E22] disabled:opacity-30 transition-colors"
                    title="Move down"
                  >
                    <GripVertical className="w-4 h-4 text-[#7A9988] -rotate-90" />
                  </button>
                  <button
                    onClick={() => removeMember(member.id)}
                    className="p-1.5 rounded hover:bg-red-50 dark:hover:bg-red-950/30 text-red-500 transition-colors"
                    title="Remove member"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>

        {form.teamMembers.length > 0 && (
          <div className="mt-4 flex justify-end">
            <button
              onClick={save}
              disabled={saving}
              className="flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#075C3B] hover:bg-[#05482E] dark:bg-[#10B981] dark:hover:bg-[#059669] text-white dark:text-[#032216] text-sm font-bold disabled:opacity-60 transition-colors"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Saving…' : 'Save All Changes'}
            </button>
          </div>
        )}
      </section>

      <MediaPickerDrawer
        open={Boolean(pickerTarget)}
        onClose={() => setPickerTarget(null)}
        currentUrl={
          pickerTarget?.kind === 'hero'
            ? form.heroImageUrl
            : pickerTarget?.kind === 'member'
              ? form.teamMembers.find((m) => m.id === pickerTarget.id)?.imageUrl ?? null
              : null
        }
        defaultFolder={pickerTarget?.kind === 'hero' ? 'about' : 'avatars'}
        uploadFolder={pickerTarget?.kind === 'hero' ? 'about' : 'avatars'}
        title={
          pickerTarget?.kind === 'hero'
            ? 'Select About Banner Image'
            : `Select Photo · ${pickerTarget?.kind === 'member' ? pickerTarget.name : 'Team Member'}`
        }
        subtitle="Pick a Cloudinary asset or upload a new photo directly — no manual URL copy-paste required."
        onSelect={(secureUrl) => {
          if (pickerTarget?.kind === 'hero') {
            setForm((f) => ({ ...f, heroImageUrl: secureUrl }));
          } else if (pickerTarget?.kind === 'member') {
            updateMember(pickerTarget.id, { imageUrl: secureUrl });
          }
        }}
      />
    </div>
  );
}
