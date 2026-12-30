'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ImagePlus,
  Images,
  Link2,
  Loader2,
  RefreshCw,
  Search,
  Upload,
} from 'lucide-react';
import { SlideOverDrawer } from '@/components/ui/SlideOverDrawer';
import { superadminApi, type MediaLibraryItem } from '@/lib/superadminApi';

interface MediaPickerDrawerProps {
  open: boolean;
  onClose: () => void;
  onSelect: (secureUrl: string) => void;
  currentUrl?: string | null;
  defaultFolder?: 'all' | 'about' | 'avatars' | 'categories' | 'products' | 'posts';
  uploadFolder?: 'about' | 'avatars' | 'categories';
  title?: string;
  subtitle?: string;
}

const FOLDER_TABS: Array<{ key: NonNullable<MediaPickerDrawerProps['defaultFolder']>; label: string }> = [
  { key: 'all', label: 'All Media' },
  { key: 'about', label: 'About & Banner' },
  { key: 'avatars', label: 'Avatars' },
  { key: 'categories', label: 'Categories' },
  { key: 'products', label: 'Products' },
  { key: 'posts', label: 'Farm Posts' },
];

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return 'Cloud asset';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(0)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}

export function MediaPickerDrawer({
  open,
  onClose,
  onSelect,
  currentUrl,
  defaultFolder = 'all',
  uploadFolder = 'about',
  title = 'Choose or Upload Image',
  subtitle = 'Pick an existing Cloudinary asset or upload a new JPEG, PNG, or WebP file.',
}: MediaPickerDrawerProps) {
  const [items, setItems] = useState<MediaLibraryItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [folder, setFolder] = useState<NonNullable<MediaPickerDrawerProps['defaultFolder']>>(defaultFolder);
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [showUrlFallback, setShowUrlFallback] = useState(false);
  const [manualUrl, setManualUrl] = useState(currentUrl || '');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setFolder(defaultFolder);
      setManualUrl(currentUrl || '');
      setShowUrlFallback(false);
      setError(null);
    }
  }, [open, defaultFolder, currentUrl]);

  const loadLibrary = useCallback(async (targetFolder: string) => {
    setLoading(true);
    setError(null);
    try {
      const list = await superadminApi.getMediaLibrary(targetFolder);
      setItems(Array.isArray(list) ? list : []);
    } catch (err: any) {
      setError(err?.message || 'Unable to load Cloudinary media library.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    void loadLibrary(folder);
  }, [open, folder, loadLibrary]);

  const handleUploadFile = async (file: File) => {
    setUploading(true);
    setError(null);
    try {
      const uploaded = await superadminApi.uploadMediaImage(file, uploadFolder);
      const nextItem: MediaLibraryItem = {
        publicId: uploaded.publicId,
        secureUrl: uploaded.secureUrl,
        format: uploaded.format,
        bytes: uploaded.bytes,
        folder: uploaded.folder,
        createdAt: new Date().toISOString(),
      };
      setItems((prev) => [nextItem, ...prev.filter((i) => i.secureUrl !== uploaded.secureUrl)]);
      onSelect(uploaded.secureUrl);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Upload failed. Only JPEG, PNG, and WebP images under 5 MB are supported.');
    } finally {
      setUploading(false);
    }
  };

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (i) =>
        i.publicId.toLowerCase().includes(q) ||
        i.folder.toLowerCase().includes(q) ||
        i.secureUrl.toLowerCase().includes(q)
    );
  }, [items, search]);

  return (
    <SlideOverDrawer
      open={open}
      onClose={() => !uploading && onClose()}
      maxWidthClass="max-w-2xl"
      icon={<Images className="w-5 h-5 text-[#075C3B] dark:text-[#34D399]" />}
      title={title}
      subtitle={subtitle}
    >
      <div className="space-y-4">
        {/* Upload Zone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            const dropped = e.dataTransfer.files?.[0];
            if (dropped) void handleUploadFile(dropped);
          }}
          className={`rounded-2xl border-2 border-dashed p-4 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
            dragActive
              ? 'border-[#075C3B] bg-[#E8F5EE] dark:border-[#10B981] dark:bg-[#103224]'
              : 'border-[#CFE0D6] dark:border-[#1E3A2F] bg-[#F7FAF8] dark:bg-[#0D1E17]'
          }`}
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#075C3B]/10 dark:bg-[#10B981]/15 flex items-center justify-center text-[#075C3B] dark:text-[#34D399] shrink-0">
              {uploading ? <Loader2 className="w-5 h-5 animate-spin" /> : <ImagePlus className="w-5 h-5" />}
            </div>
            <div>
              <p className="text-xs font-bold text-[#11382B] dark:text-[#E8F7EE]">
                {uploading ? 'Uploading image to Cloudinary…' : 'Upload a new photo'}
              </p>
              <p className="text-[11px] text-[#517663] dark:text-[#88B8A0]">
                Drag and drop or browse from device (JPEG, PNG, WebP · max 5 MB)
              </p>
            </div>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => {
              const picked = e.target.files?.[0];
              e.target.value = '';
              if (picked) void handleUploadFile(picked);
            }}
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#075C3B] hover:bg-[#05482E] dark:bg-[#10B981] dark:hover:bg-[#059669] text-white dark:text-[#042117] text-xs font-bold transition-colors cursor-pointer disabled:opacity-60 shrink-0"
          >
            {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
            <span>Browse Device</span>
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-700 dark:text-rose-300">
            {error}
          </div>
        )}

        {/* Filter & Search Bar */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {FOLDER_TABS.map((tab) => {
                const active = folder === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setFolder(tab.key)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#075C3B] border-[#075C3B] text-white dark:bg-[#10B981] dark:border-[#10B981] dark:text-[#032216]'
                        : 'bg-white dark:bg-[#0E1E17] border-[#DCE7E0] dark:border-[#1E3A2F] text-[#517663] dark:text-[#9EC4B0] hover:border-[#075C3B]/40'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => void loadLibrary(folder)}
              disabled={loading}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#DCE7E0] dark:border-[#1E3A2F] text-[11px] font-semibold text-[#517663] dark:text-[#9EC4B0] hover:bg-white dark:hover:bg-[#11221C] cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter Cloudinary media by name or folder…"
              className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-[#DCE7E0] dark:border-[#1E3A2F] bg-white dark:bg-[#0D1E17] text-[#142E24] dark:text-[#E8F7EE] focus:outline-none focus:ring-2 focus:ring-[#075C3B]/25"
            />
          </div>
        </div>

        {/* Visual Media Grid */}
        {loading ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {[0, 1, 2, 3, 4, 5].map((n) => (
              <div
                key={n}
                className="aspect-square rounded-xl bg-gray-100 dark:bg-[#11221C] animate-pulse border border-[#E2EAE5] dark:border-[#1E3A2F]"
              />
            ))}
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="py-10 text-center rounded-2xl border border-[#E2EAE5] dark:border-[#1E3A2F] bg-white dark:bg-[#0D1E17]">
            <Images className="w-8 h-8 mx-auto text-[#7A9988] opacity-60 mb-2" />
            <p className="text-xs font-semibold text-[#11382B] dark:text-[#E8F7EE]">
              No matching images in this folder yet
            </p>
            <p className="text-[11px] text-[#517663] dark:text-[#88B8A0] mt-0.5">
              Upload a new photo above or switch to All Media.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {filteredItems.map((asset) => {
              const isSelected = Boolean(currentUrl && currentUrl === asset.secureUrl);
              const label = asset.publicId.split('/').pop() || asset.folder;
              return (
                <button
                  key={asset.publicId + asset.secureUrl}
                  type="button"
                  onClick={() => {
                    onSelect(asset.secureUrl);
                    onClose();
                  }}
                  className={`group relative text-left rounded-xl overflow-hidden border transition-all cursor-pointer bg-white dark:bg-[#0D1E17] ${
                    isSelected
                      ? 'border-[#075C3B] dark:border-[#10B981] ring-2 ring-[#075C3B]/30 dark:ring-[#10B981]/30'
                      : 'border-[#DCE7E0] dark:border-[#1E3A2F] hover:border-[#075C3B] dark:hover:border-[#10B981]'
                  }`}
                >
                  <div className="aspect-square bg-[#EEF4F0] dark:bg-[#08150F] overflow-hidden relative">
                    <img
                      src={asset.secureUrl}
                      alt={label}
                      loading="lazy"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                    <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded-md bg-black/65 text-[9px] font-bold uppercase tracking-wide text-white">
                      {asset.folder}
                    </span>
                    {isSelected && (
                      <span className="absolute top-2 right-2 w-6 h-6 rounded-full bg-[#075C3B] dark:bg-[#10B981] text-white dark:text-[#032216] flex items-center justify-center shadow">
                        <Check className="w-3.5 h-3.5" />
                      </span>
                    )}
                  </div>
                  <div className="p-2">
                    <p className="text-[11px] font-bold text-[#11382B] dark:text-[#E8F7EE] truncate">
                      {label}
                    </p>
                    <p className="text-[10px] text-[#517663] dark:text-[#88B8A0] uppercase">
                      {asset.format}
                      {asset.width && asset.height ? ` · ${asset.width}×${asset.height}` : ''}
                      {asset.bytes ? ` · ${formatBytes(asset.bytes)}` : ''}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {/* Optional Custom URL Disclosure */}
        <div className="pt-2 border-t border-[#E2EAE5] dark:border-[#1E3A2F]">
          <button
            type="button"
            onClick={() => setShowUrlFallback((prev) => !prev)}
            className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#517663] dark:text-[#88B8A0] hover:text-[#075C3B] dark:hover:text-[#34D399] cursor-pointer"
          >
            <Link2 className="w-3.5 h-3.5" />
            <span>{showUrlFallback ? 'Hide external URL option' : 'Or use an external HTTPS image URL'}</span>
          </button>

          {showUrlFallback && (
            <div className="mt-2 flex gap-2">
              <input
                type="url"
                value={manualUrl}
                onChange={(e) => setManualUrl(e.target.value)}
                placeholder="https://res.cloudinary.com/..."
                className="flex-1 rounded-xl border border-[#DCE7E0] dark:border-[#1E3A2F] bg-white dark:bg-[#0D1E17] px-3 py-2 text-xs text-[#142E24] dark:text-[#E8F7EE] focus:outline-none focus:ring-2 focus:ring-[#075C3B]/25"
              />
              <button
                type="button"
                disabled={!manualUrl.trim()}
                onClick={() => {
                  if (!manualUrl.trim()) return;
                  onSelect(manualUrl.trim());
                  onClose();
                }}
                className="px-3.5 py-2 rounded-xl bg-[#075C3B] dark:bg-[#10B981] text-white dark:text-[#032216] text-xs font-bold disabled:opacity-50 cursor-pointer"
              >
                Use URL
              </button>
            </div>
          )}
        </div>
      </div>
    </SlideOverDrawer>
  );
}
