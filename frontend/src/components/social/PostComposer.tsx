'use client';

import React, { useState, useRef } from 'react';
import { FileText, Image as ImageIcon, Upload, X, Loader2, CheckCircle2, Lock } from 'lucide-react';
import {
  socialApi,
  ACTIVITY_CATEGORY_LABELS,
  type ActivityCategory,
  type FarmerPostItem,
} from '@/lib/socialApi';
import { getHumanReadableErrorMessage } from '@/lib/errorHandler';

interface PostComposerProps {
  isVerified: boolean;
  verificationStatus?: string;
  onPostPublished: (post: FarmerPostItem) => void;
}

const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

export function PostComposer({
  isVerified,
  verificationStatus = 'PENDING',
  onPostPublished,
}: PostComposerProps) {
  const [contentType, setContentType] = useState<'TEXT' | 'IMAGE'>('TEXT');
  const [activityCategory, setActivityCategory] = useState<ActivityCategory>('HARVESTING');
  const [textContent, setTextContent] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [uploadStage, setUploadStage] = useState<'idle' | 'uploading' | 'publishing'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  function clearImage() {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(null);
    setPreviewUrl(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    setError(null);
    setSuccessMsg(null);
    const file = e.target.files?.[0];
    if (!file) return;

    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      setError('Please choose a JPEG, PNG, or WebP image file.');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    if (file.size > MAX_UPLOAD_BYTES) {
      setError('Image size must be 5 MB or smaller.');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    clearImage();
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!isVerified || submitting) return;

    const cleanedText = textContent.trim();
    if (contentType === 'TEXT' && !cleanedText) {
      setError('Please describe your farm activity before publishing.');
      return;
    }
    if (contentType === 'IMAGE' && !selectedFile) {
      setError('Please select a photo for an image activity post.');
      return;
    }
    if (cleanedText.length > 1500) {
      setError('Activity update must be 1,500 characters or fewer.');
      return;
    }

    setSubmitting(true);
    setError(null);
    setSuccessMsg(null);

    try {
      let imageUrl: string | null = null;
      let imagePublicId: string | null = null;

      if (contentType === 'IMAGE' && selectedFile) {
        setUploadStage('uploading');
        try {
          const uploaded = await socialApi.uploadPostImage(selectedFile);
          imageUrl = uploaded.imageUrl;
          imagePublicId = uploaded.imagePublicId;
        } catch {
          throw new Error('Unable to upload the image. Please try again.');
        }
      }

      setUploadStage('publishing');
      const created = await socialApi.createPost({
        contentType,
        activityCategory,
        textContent: cleanedText || null,
        ...(imageUrl ? { imageUrl, imagePublicId } : {}),
      });

      setTextContent('');
      clearImage();
      setContentType('TEXT');
      setSuccessMsg('Your post was published successfully.');
      onPostPublished(created);
    } catch (err: any) {
      setError(
        err?.message === 'Unable to upload the image. Please try again.'
          ? 'Unable to upload the image. Please try again.'
          : getHumanReadableErrorMessage(err, 'Unable to publish your post right now.')
      );
    } finally {
      setSubmitting(false);
      setUploadStage('idle');
    }
  }

  if (!isVerified) {
    return (
      <div className="rounded-2xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 p-5 flex items-start gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-900/60 dark:text-amber-300 shrink-0">
          <Lock className="h-5 w-5" />
        </div>
        <div>
          <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            Farmer verification required to publish activity updates
          </h3>
          <p className="mt-1 text-xs sm:text-sm text-zinc-600 dark:text-zinc-400">
            Your farm verification status is currently{' '}
            <span className="font-semibold">{verificationStatus}</span>. Once an administrator approves your farm profile, you can publish daily updates and photos here.
          </p>
        </div>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 sm:p-5 shadow-xs space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
            Share Daily Farm Activity
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Show buyers how your crops grow from planting to harvest.
          </p>
        </div>

        <div className="inline-flex rounded-xl bg-zinc-100 dark:bg-zinc-800 p-1 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => {
              setContentType('TEXT');
              setError(null);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
              contentType === 'TEXT'
                ? 'bg-white dark:bg-zinc-900 text-emerald-700 dark:text-emerald-400 shadow-xs'
                : 'text-zinc-600 dark:text-zinc-400'
            }`}
          >
            <FileText className="h-3.5 w-3.5" />
            Text Update
          </button>
          <button
            type="button"
            onClick={() => {
              setContentType('IMAGE');
              setError(null);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
              contentType === 'IMAGE'
                ? 'bg-white dark:bg-zinc-900 text-emerald-700 dark:text-emerald-400 shadow-xs'
                : 'text-zinc-600 dark:text-zinc-400'
            }`}
          >
            <ImageIcon className="h-3.5 w-3.5" />
            Photo Update
          </button>
        </div>
      </div>

      <div>
        <label
          htmlFor="activity-category"
          className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1"
        >
          Activity Stage
        </label>
        <select
          id="activity-category"
          value={activityCategory}
          onChange={(e) => setActivityCategory(e.target.value as ActivityCategory)}
          disabled={submitting}
          className="w-full sm:w-64 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 focus:border-emerald-600 focus:outline-none"
        >
          {Object.entries(ACTIVITY_CATEGORY_LABELS).map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label
          htmlFor="post-text-input"
          className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1"
        >
          {contentType === 'IMAGE' ? 'Photo caption (optional)' : 'Activity update'}
        </label>
        <textarea
          id="post-text-input"
          rows={3}
          maxLength={1500}
          value={textContent}
          onChange={(e) => {
            setTextContent(e.target.value);
            if (successMsg) setSuccessMsg(null);
          }}
          disabled={submitting}
          placeholder="Example: Irrigated 2 hectares of Roma tomatoes this morning. Harvest starts next Tuesday!"
          className="w-full rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3.5 py-2.5 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:border-emerald-600 focus:bg-white dark:focus:bg-zinc-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
        />
        <div className="mt-1 text-right text-[11px] text-zinc-400">
          {textContent.length}/1500
        </div>
      </div>

      {contentType === 'IMAGE' && (
        <div>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={handleFileChange}
            disabled={submitting}
            className="hidden"
            id="farmer-post-image-input"
          />

          {previewUrl ? (
            <div className="relative overflow-hidden rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-100 dark:bg-zinc-950">
              <img
                src={previewUrl}
                alt="Selected farm activity preview"
                className="w-full max-h-72 object-cover"
              />
              <button
                type="button"
                onClick={clearImage}
                disabled={submitting}
                aria-label="Remove selected image"
                className="absolute top-2.5 right-2.5 rounded-full bg-black/70 hover:bg-black text-white p-1.5"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <label
              htmlFor="farmer-post-image-input"
              className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950/60 p-6 cursor-pointer hover:border-emerald-500 transition-colors"
            >
              <Upload className="h-7 w-7 text-emerald-700 dark:text-emerald-400 mb-2" />
              <span className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
                Tap to choose a farm photo
              </span>
              <span className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                1 image per post • JPEG, PNG, or WebP up to 5 MB
              </span>
            </label>
          )}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 dark:border-rose-900/60 dark:bg-rose-950/40 px-3.5 py-2.5 text-xs sm:text-sm text-rose-700 dark:text-rose-300"
        >
          {error}
        </div>
      )}

      {successMsg && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 dark:border-emerald-900/60 dark:bg-emerald-950/40 px-3.5 py-2.5 text-xs sm:text-sm text-emerald-800 dark:text-emerald-300"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={
            submitting ||
            (contentType === 'TEXT' && !textContent.trim()) ||
            (contentType === 'IMAGE' && !selectedFile)
          }
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 px-5 py-2.5 text-sm font-semibold text-white transition-colors"
        >
          {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
          {uploadStage === 'uploading'
            ? 'Uploading photo...'
            : uploadStage === 'publishing'
            ? 'Publishing...'
            : 'Publish Update'}
        </button>
      </div>
    </form>
  );
}
