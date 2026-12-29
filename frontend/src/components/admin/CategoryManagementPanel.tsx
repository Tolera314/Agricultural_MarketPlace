'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Edit2,
  Eye,
  EyeOff,
  Loader2,
  Package,
  Plus,
  RefreshCw,
  Search,
  Tags,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { adminApi, type CategoryUpsertPayload, type ManagedCategoryItem } from '@/lib/adminApi';
import { superadminApi } from '@/lib/superadminApi';
import { ActionDialogModal } from '@/components/ui/ActionDialogModal';
import { PaginationBar } from '@/components/ui/PaginationBar';
import { SlideOverDrawer } from '@/components/ui/SlideOverDrawer';

function slugifyName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/&/g, ' ')
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

interface CategoryManagementPanelProps {
  mode: 'admin' | 'superadmin';
  headerLeftSlot?: React.ReactNode;
}

export function CategoryManagementPanel({ mode, headerLeftSlot }: CategoryManagementPanelProps) {
  const api = mode === 'superadmin' ? superadminApi : adminApi;

  const [categories, setCategories] = useState<ManagedCategoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Create / Edit modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ManagedCategoryItem | null>(null);
  const [formName, setFormName] = useState('');
  const [formSlug, setFormSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [formDescription, setFormDescription] = useState('');
  const [formIconUrl, setFormIconUrl] = useState('');
  const [uploadingImage, setUploadingImage] = useState(false);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const categoryFileInputRef = React.useRef<HTMLInputElement | null>(null);
  const [formActive, setFormActive] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [page, setPage] = useState(1);
  const CATS_PER_PAGE = 12;
  const [formError, setFormError] = useState<string | null>(null);

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState<ManagedCategoryItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Toggle loading per row
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const loadCategories = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const items = await api.getCategories({ includeInactive: true });
      setCategories(Array.isArray(items) ? items : []);
    } catch (err: any) {
      setError(err?.message || 'Unable to load marketplace categories.');
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    void loadCategories();
  }, [loadCategories]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return categories.filter((c) => {
      if (statusFilter === 'active' && !c.isActive) return false;
      if (statusFilter === 'inactive' && c.isActive) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.slug.toLowerCase().includes(q) ||
        (c.description || '').toLowerCase().includes(q)
      );
    });
  }, [categories, search, statusFilter]);

  const stats = useMemo(() => {
    const total = categories.length;
    const active = categories.filter((c) => c.isActive).length;
    const hidden = total - active;
    const activeListings = categories.reduce((acc, c) => acc + c.activeListingsCount, 0);
    return { total, active, hidden, activeListings };
  }, [categories]);

  const openCreateModal = () => {
    setEditing(null);
    setFormName('');
    setFormSlug('');
    setSlugTouched(false);
    setFormDescription('');
    setFormIconUrl('');
    setFormActive(true);
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (item: ManagedCategoryItem) => {
    setEditing(item);
    setFormName(item.name);
    setFormSlug(item.slug);
    setSlugTouched(true);
    setFormDescription(item.description || '');
    const resolvedIcon =
      item.iconUrl && !item.iconUrl.startsWith('/images/')
        ? item.iconUrl
        : item.image && !item.image.startsWith('/images/')
          ? item.image
          : '';
    setFormIconUrl(resolvedIcon);
    setFormActive(item.isActive);
    setFormError(null);
    setModalOpen(true);
  };

  const handleUploadCategoryFile = async (file: File) => {
    setUploadingImage(true);
    setFormError(null);
    try {
      const uploaded = await api.uploadCategoryImage(file);
      setFormIconUrl(uploaded.secureUrl);
    } catch (err: any) {
      setFormError(err?.message || 'Failed to upload category image (JPEG, PNG, WebP under 5MB).');
    } finally {
      setUploadingImage(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = formName.trim();
    if (cleanName.length < 2) {
      setFormError('Category name must be at least 2 characters.');
      return;
    }

    const payload: CategoryUpsertPayload = {
      name: cleanName,
      slug: (slugTouched ? formSlug : slugifyName(cleanName)).trim() || undefined,
      description: formDescription.trim() || null,
      iconUrl: formIconUrl.trim() || null,
      isActive: formActive,
    };

    setSubmitting(true);
    setFormError(null);
    try {
      if (editing) {
        const updated = await api.updateCategory(editing.id, payload);
        setCategories((prev) => prev.map((c) => (c.id === editing.id ? updated : c)));
        setBanner({ type: 'success', message: `Category "${updated.name}" updated successfully.` });
      } else {
        const created = await api.createCategory(payload);
        setCategories((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)));
        setBanner({ type: 'success', message: `Category "${created.name}" created and synced to storefront & farmers.` });
      }
      setModalOpen(false);
    } catch (err: any) {
      setFormError(err?.message || 'Unable to save category. Please check inputs.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleActive = async (item: ManagedCategoryItem) => {
    setTogglingId(item.id);
    setBanner(null);
    try {
      const updated = await api.updateCategory(item.id, { isActive: !item.isActive });
      setCategories((prev) => prev.map((c) => (c.id === item.id ? updated : c)));
      setBanner({
        type: 'success',
        message: `"${updated.name}" is now ${updated.isActive ? 'active on the marketplace and landing page' : 'hidden from public browsing'}.`,
      });
    } catch (err: any) {
      setBanner({ type: 'error', message: err?.message || 'Failed to update category visibility.' });
    } finally {
      setTogglingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setBanner(null);
    try {
      await api.deleteCategory(deleteTarget.id);
      setCategories((prev) => prev.filter((c) => c.id !== deleteTarget.id));
      setBanner({ type: 'success', message: `Category "${deleteTarget.name}" removed.` });
      setDeleteTarget(null);
    } catch (err: any) {
      setBanner({ type: 'error', message: err?.message || 'Unable to delete category.' });
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white dark:bg-[#0D2118] border border-[#E3EAE5] dark:border-emerald-900/40 rounded-2xl p-5 shadow-xs">
        <div className="flex items-center gap-3">
          {headerLeftSlot}
          <div className="w-11 h-11 rounded-2xl bg-[#075C3B]/10 dark:bg-[#10B981]/15 flex items-center justify-center text-[#075C3B] dark:text-[#10B981] shrink-0">
            <Tags className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg sm:text-xl font-extrabold text-[#142E24] dark:text-white">
              Marketplace Categories
            </h1>
            <p className="text-xs text-[#6B877B] dark:text-[#8EAB9E]">
              Single source of truth synchronized across Landing Page, Marketplace sidebar, and Farmer listings
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => void loadCategories()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-[#D4E2DA] dark:border-emerald-900/60 text-xs font-semibold text-[#142E24] dark:text-emerald-200 hover:bg-[#F4F8F5] dark:hover:bg-white/5 transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#075C3B] hover:bg-[#05482E] dark:bg-[#10B981] dark:hover:bg-[#059669] text-white dark:text-[#042117] text-xs font-bold shadow-sm transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add Category
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {banner && (
        <div
          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-xs font-semibold ${
            banner.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/35 border-emerald-200 dark:border-emerald-800 text-[#075C3B] dark:text-emerald-300'
              : 'bg-rose-50 dark:bg-rose-950/35 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
          }`}
        >
          <span>{banner.message}</span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="p-1 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
            aria-label="Dismiss notification"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white dark:bg-[#0D2118] border border-[#E3EAE5] dark:border-emerald-900/40 rounded-2xl p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#6B877B] dark:text-[#8EAB9E]">
            Total Categories
          </p>
          <p className="text-2xl font-extrabold text-[#142E24] dark:text-white mt-1">{stats.total}</p>
        </div>
        <div className="bg-white dark:bg-[#0D2118] border border-[#E3EAE5] dark:border-emerald-900/40 rounded-2xl p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#6B877B] dark:text-[#8EAB9E]">
            Active Storefront
          </p>
          <p className="text-2xl font-extrabold text-[#075C3B] dark:text-[#10B981] mt-1">{stats.active}</p>
        </div>
        <div className="bg-white dark:bg-[#0D2118] border border-[#E3EAE5] dark:border-emerald-900/40 rounded-2xl p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#6B877B] dark:text-[#8EAB9E]">
            Hidden / Inactive
          </p>
          <p className="text-2xl font-extrabold text-amber-600 dark:text-amber-400 mt-1">{stats.hidden}</p>
        </div>
        <div className="bg-white dark:bg-[#0D2118] border border-[#E3EAE5] dark:border-emerald-900/40 rounded-2xl p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#6B877B] dark:text-[#8EAB9E]">
            Live Active Listings
          </p>
          <p className="text-2xl font-extrabold text-[#142E24] dark:text-white mt-1">{stats.activeListings}</p>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-[#0D2118] border border-[#E3EAE5] dark:border-emerald-900/40 rounded-2xl p-4">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#6B877B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
            placeholder="Search categories by name, slug, or description..."
            className="w-full pl-10 pr-4 py-2 text-xs rounded-xl border border-[#D4E2DA] dark:border-emerald-900/50 bg-[#F7FAF8] dark:bg-[#071912] text-[#142E24] dark:text-white placeholder:text-[#6B877B] focus:outline-none focus:ring-2 focus:ring-[#075C3B]/25 dark:focus:ring-[#10B981]/30"
          />
        </div>

        <div className="flex items-center gap-1.5">
          {(['all', 'active', 'inactive'] as const).map((tab) => {
            const active = statusFilter === tab;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => {
                  setPage(1);
                  setStatusFilter(tab);
                }}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold capitalize transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#075C3B] text-white dark:bg-[#10B981] dark:text-[#042117]'
                    : 'bg-[#F4F8F5] dark:bg-white/5 text-[#4A6B5D] dark:text-[#9CB8AB] hover:bg-[#E7F0EA] dark:hover:bg-white/10'
                }`}
              >
                {tab === 'all' ? `All (${categories.length})` : tab === 'active' ? `Active (${stats.active})` : `Inactive (${stats.hidden})`}
              </button>
            );
          })}
        </div>
      </div>

      {/* Content */}
      {error ? (
        <div className="bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 rounded-2xl p-6 text-center space-y-3">
          <p className="text-sm font-bold text-rose-700 dark:text-rose-300">{error}</p>
          <button
            type="button"
            onClick={() => void loadCategories()}
            className="px-4 py-2 rounded-xl bg-[#075C3B] hover:bg-[#05482E] dark:bg-[#10B981] dark:hover:bg-[#059669] text-white dark:text-[#042117] text-xs font-bold cursor-pointer"
          >
            Retry Loading
          </button>
        </div>
      ) : loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="h-44 rounded-2xl bg-white dark:bg-[#0D2118] border border-[#E3EAE5] dark:border-emerald-900/40 animate-pulse p-5"
            />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white dark:bg-[#0D2118] border border-[#E3EAE5] dark:border-emerald-900/40 rounded-2xl p-10 text-center space-y-3">
          <Tags className="w-10 h-10 text-[#6B877B] mx-auto opacity-70" />
          <h3 className="text-base font-bold text-[#142E24] dark:text-white">No categories match your filters</h3>
          <p className="text-xs text-[#6B877B] dark:text-[#8EAB9E] max-w-md mx-auto">
            Create a category or clear your search filter to see existing catalog categories.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setStatusFilter('all');
            }}
            className="px-4 py-2 rounded-xl bg-[#075C3B] hover:bg-[#05482E] dark:bg-[#10B981] dark:hover:bg-[#059669] text-white dark:text-[#042117] text-xs font-bold cursor-pointer"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filtered.slice((page - 1) * CATS_PER_PAGE, page * CATS_PER_PAGE).map((item) => {
            const busy = togglingId === item.id;
            return (
              <div
                key={item.id}
                className={`bg-white dark:bg-[#0D2118] border rounded-2xl p-4 shadow-xs transition-all flex flex-col justify-between gap-4 ${
                  item.isActive
                    ? 'border-[#E3EAE5] dark:border-emerald-900/40'
                    : 'border-amber-200/80 dark:border-amber-900/40 opacity-85'
                }`}
              >
                <div className="flex items-start gap-3.5">
                  <div className="w-16 h-16 rounded-xl overflow-hidden bg-[#EEF4F0] dark:bg-[#071912] border border-[#DDE7E0] dark:border-emerald-900/50 shrink-0 flex items-center justify-center">
                    {item.image && !failedImages[item.id] ? (
                      <img
                        src={item.image}
                        alt={item.name}
                        className="w-full h-full object-cover"
                        onError={() =>
                          setFailedImages((prev) => ({ ...prev, [item.id]: true }))
                        }
                      />
                    ) : (
                      <Tags className="w-6 h-6 text-[#075C3B]/60 dark:text-[#10B981]/60" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-extrabold text-[#142E24] dark:text-white truncate">
                        {item.name}
                      </h3>
                      <span
                        className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          item.isActive
                            ? 'bg-emerald-100 text-[#075C3B] dark:bg-emerald-900/50 dark:text-[#10B981]'
                            : 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
                        }`}
                      >
                        {item.isActive ? 'Active' : 'Hidden'}
                      </span>
                    </div>
                    <p className="text-[11px] font-mono text-[#6B877B] dark:text-[#8EAB9E] mt-0.5 truncate">
                      /{item.slug}
                    </p>
                    <p className="text-xs text-[#4A6B5D] dark:text-[#9CB8AB] mt-1.5 line-clamp-2 min-h-[2rem]">
                      {item.description || 'No description configured yet.'}
                    </p>
                  </div>
                </div>

                <div className="pt-3 border-t border-[#E3EAE5] dark:border-emerald-900/40 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#4A6B5D] dark:text-[#9CB8AB]">
                    <Package className="w-3.5 h-3.5 text-[#075C3B] dark:text-[#10B981]" />
                    <span>
                      {item.activeListingsCount} live · {item.totalListingsCount} total
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleToggleActive(item)}
                      title={item.isActive ? 'Hide from storefront' : 'Publish to storefront'}
                      className="p-2 rounded-lg border border-[#DDE7E0] dark:border-emerald-900/50 text-[#142E24] dark:text-emerald-200 hover:bg-[#F4F8F5] dark:hover:bg-white/5 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {busy ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : item.isActive ? (
                        <EyeOff className="w-3.5 h-3.5" />
                      ) : (
                        <Eye className="w-3.5 h-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(item)}
                      title="Edit category"
                      className="p-2 rounded-lg border border-[#DDE7E0] dark:border-emerald-900/50 text-[#075C3B] dark:text-[#10B981] hover:bg-[#F4F8F5] dark:hover:bg-white/5 transition-colors cursor-pointer"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={item.totalListingsCount > 0}
                      onClick={() => setDeleteTarget(item)}
                      title={
                        item.totalListingsCount > 0
                          ? 'In use by farm listings — hide instead of deleting'
                          : 'Delete unused category'
                      }
                      className="p-2 rounded-lg border border-[#DDE7E0] dark:border-emerald-900/50 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
          </div>
          <div className="bg-white dark:bg-[#0D2118] border border-[#E3EAE5] dark:border-emerald-900/40 rounded-2xl overflow-hidden">
            <PaginationBar
              page={page}
              totalPages={Math.max(1, Math.ceil(filtered.length / CATS_PER_PAGE))}
              totalItems={filtered.length}
              pageSize={CATS_PER_PAGE}
              loading={loading}
              itemLabel="categories"
              onPageChange={setPage}
            />
          </div>
        </div>
      )}

      {/* Create / Edit Right Slide-Over Drawer */}
      <SlideOverDrawer
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        maxWidthClass="max-w-lg"
        icon={<Tags className="w-5 h-5 text-emerald-600" />}
        title={editing ? `Edit "${editing.name}"` : 'Add Marketplace Category'}
        subtitle="Synchronized immediately across Landing Page, Marketplace, and Farmer catalogs"
      >
        <form onSubmit={handleSave} className="space-y-4">
              {formError && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/35 border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-700 dark:text-rose-300">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-bold text-[#142E24] dark:text-emerald-100 mb-1">
                    Category Name <span className="text-rose-500">*</span>
                  </label>
                  <input
                    required
                    type="text"
                    value={formName}
                    onChange={(e) => {
                      const next = e.target.value;
                      setFormName(next);
                      if (!slugTouched) {
                        setFormSlug(slugifyName(next));
                      }
                    }}
                    placeholder="e.g. Organic Honey & Beeswax"
                    className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-[#D4E2DA] dark:border-[#163D2F] bg-[#F7FAF8] dark:bg-[#071912] text-[#142E24] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#075C3B]/25 dark:focus:ring-[#10B981]/30"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#142E24] dark:text-emerald-100 mb-1">
                    URL Slug
                  </label>
                  <input
                    type="text"
                    value={formSlug}
                    onChange={(e) => {
                      setSlugTouched(true);
                      setFormSlug(slugifyName(e.target.value));
                    }}
                    placeholder="auto-generated-slug"
                    className="w-full px-3.5 py-2.5 text-xs font-mono rounded-xl border border-[#D4E2DA] dark:border-[#163D2F] bg-[#F7FAF8] dark:bg-[#071912] text-[#142E24] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#075C3B]/25 dark:focus:ring-[#10B981]/30"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#142E24] dark:text-emerald-100 mb-1">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  placeholder="Short description shown in marketplace category header..."
                  className="w-full px-3.5 py-2 text-xs rounded-xl border border-[#D4E2DA] dark:border-[#163D2F] bg-[#F7FAF8] dark:bg-[#071912] text-[#142E24] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#075C3B]/25 dark:focus:ring-[#10B981]/30 resize-none"
                />
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-bold text-[#142E24] dark:text-emerald-100">
                  Category Image (Cloudinary Upload)
                </label>
                <div className="flex items-center gap-3 p-3 rounded-xl border border-[#DDE7E0] dark:border-[#163D2F] bg-[#F7FAF8] dark:bg-[#071912]">
                  <div className="w-16 h-16 rounded-xl overflow-hidden bg-white dark:bg-[#0D2118] border border-[#DDE7E0] dark:border-[#163D2F] shrink-0 flex items-center justify-center">
                    {formIconUrl ? (
                      <img
                        src={formIconUrl}
                        alt={formName || 'Category preview'}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Tags className="w-6 h-6 text-[#6B877B] dark:text-[#8EAB9E]" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        ref={categoryFileInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (file) void handleUploadCategoryFile(file);
                        }}
                      />
                      <button
                        type="button"
                        disabled={uploadingImage}
                        onClick={() => categoryFileInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#075C3B] hover:bg-[#05482E] dark:bg-[#10B981] dark:hover:bg-[#059669] text-white dark:text-[#042117] text-xs font-bold transition-colors cursor-pointer disabled:opacity-60"
                      >
                        {uploadingImage ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Upload className="w-3.5 h-3.5" />
                        )}
                        <span>{formIconUrl ? 'Replace Image' : 'Upload Image'}</span>
                      </button>
                      {formIconUrl && (
                        <button
                          type="button"
                          onClick={() => setFormIconUrl('')}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 dark:border-rose-900/50 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-xs font-semibold cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Remove</span>
                        </button>
                      )}
                    </div>
                    <p className="text-[11px] text-[#6B877B] dark:text-[#8EAB9E]">
                      Upload a real JPEG, PNG, or WebP photo to Cloudinary (max 5 MB).
                    </p>
                  </div>
                </div>
                <input
                  type="url"
                  value={formIconUrl}
                  onChange={(e) => setFormIconUrl(e.target.value)}
                  placeholder="https://res.cloudinary.com/..."
                  className="w-full px-3.5 py-2 text-xs rounded-xl border border-[#D4E2DA] dark:border-[#163D2F] bg-[#F7FAF8] dark:bg-[#071912] text-[#142E24] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#075C3B]/25 dark:focus:ring-[#10B981]/30"
                />
              </div>

              <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#F4F8F5] dark:bg-[#071912] border border-[#DDE7E0] dark:border-[#163D2F] cursor-pointer">
                <div>
                  <span className="block text-xs font-bold text-[#142E24] dark:text-white">
                    Visible on Storefront & Farmer Catalog
                  </span>
                  <span className="block text-[11px] text-[#6B877B] dark:text-[#8EAB9E]">
                    Inactive categories stay safely linked to historical orders but are hidden from public browsing
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={formActive}
                  onChange={(e) => setFormActive(e.target.checked)}
                  className="w-4 h-4 accent-[#075C3B] dark:accent-[#10B981]"
                />
              </label>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  disabled={submitting}
                  className="px-4 py-2.5 rounded-xl border border-[#D4E2DA] dark:border-[#163D2F] text-xs font-bold text-[#142E24] dark:text-emerald-200 hover:bg-[#F4F8F5] dark:hover:bg-white/5 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#075C3B] hover:bg-[#05482E] dark:bg-[#10B981] dark:hover:bg-[#059669] text-white dark:text-[#042117] text-xs font-bold shadow-sm transition-colors cursor-pointer disabled:opacity-60"
                >
                  {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {editing ? 'Save Changes' : 'Create Category'}
                </button>
              </div>
            </form>
      </SlideOverDrawer>

      {/* Delete Confirmation */}
      <ActionDialogModal
        open={Boolean(deleteTarget)}
        mode="confirm"
        danger
        loading={deleting}
        title="Delete Marketplace Category?"
        description={
          deleteTarget
            ? `Are you sure you want to permanently remove "${deleteTarget.name}"? This action cannot be undone.`
            : ''
        }
        confirmLabel="Delete Category"
        onConfirm={handleConfirmDelete}
        onClose={() => !deleting && setDeleteTarget(null)}
      />
    </div>
  );
}
