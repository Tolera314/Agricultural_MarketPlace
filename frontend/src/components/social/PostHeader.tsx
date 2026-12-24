'use client';

import React from 'react';
import Link from 'next/link';
import { BadgeCheck, Pencil, Trash2, Flag } from 'lucide-react';
import {
  ACTIVITY_CATEGORY_LABELS,
  resolveBackendMediaUrl,
  type ActivityCategory,
  type FarmerPostItem,
} from '@/lib/socialApi';
import { useT, useOptionalLanguage } from '@/context/LanguageContext';
import { t as translateForLang, type SupportedLanguage } from '@/lib/i18n';
import { SmartImage } from '@/components/ui/SmartImage';

type TranslateFn = (
  key: string,
  fallbackOrVars?: Record<string, string> | string,
  vars?: Record<string, string>
) => string;

export function formatRelativeTime(
  isoDate: string,
  t?: TranslateFn,
  lang: SupportedLanguage | string = 'en'
): string {
  const tr: TranslateFn =
    t ?? ((key, fallbackOrVars, vars) => translateForLang(lang, key, fallbackOrVars, vars));
  const then = new Date(isoDate).getTime();
  if (Number.isNaN(then)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - then) / 1000));
  if (diffSec < 60) return tr('social.justNow');
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return tr('social.minutesAgo', { count: String(mins) });
  const hours = Math.floor(mins / 60);
  if (hours < 24) return tr('social.hoursAgo', { count: String(hours) });
  const days = Math.floor(hours / 24);
  if (days < 7) return tr('social.daysAgo', { count: String(days) });
  const locale = lang === 'am' ? 'am-ET' : lang === 'om' ? 'om-ET' : 'en-US';
  return new Date(isoDate).toLocaleDateString(locale, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

interface PostHeaderProps {
  post: FarmerPostItem;
  isOwner?: boolean;
  canReport?: boolean;
  onEdit?: () => void;
  onDelete?: () => void;
  onReport?: () => void;
  linkToFarmer?: boolean;
}

export function PostHeader({
  post,
  isOwner = false,
  canReport = false,
  onEdit,
  onDelete,
  onReport,
  linkToFarmer = true,
}: PostHeaderProps) {
  const t = useT();
  const language = useOptionalLanguage()?.language ?? 'en';
  const avatarSrc = resolveBackendMediaUrl(post.farmer.avatarUrl);
  const initials = (post.farmer.farmName || post.farmer.fullName || 'F')
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');

  const categoryLabel = post.activityCategory
    ? t(`social.cat.${post.activityCategory}` as never, ACTIVITY_CATEGORY_LABELS[post.activityCategory as ActivityCategory])
    : null;

  return (
    <div className="flex items-start justify-between gap-3">
      <div className="flex items-center gap-3 min-w-0">
        {avatarSrc ? (
          <SmartImage
            src={avatarSrc}
            alt={post.farmer.farmName || post.farmer.fullName}
            width={40}
            height={40}
            className="h-10 w-10 rounded-full object-cover border border-emerald-200 dark:border-emerald-800 shrink-0"
          />
        ) : (
          <div className="h-10 w-10 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300 flex items-center justify-center font-semibold text-sm shrink-0 border border-emerald-200 dark:border-emerald-800">
            {initials || 'F'}
          </div>
        )}

        <div className="min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            {linkToFarmer ? (
              <Link
                href={`/farmers/${encodeURIComponent(post.farmer.id)}`}
                className="font-semibold text-sm text-zinc-900 dark:text-zinc-100 hover:text-emerald-700 dark:hover:text-emerald-400 truncate"
              >
                {post.farmer.farmName || post.farmer.fullName}
              </Link>
            ) : (
              <span className="font-semibold text-sm text-zinc-900 dark:text-zinc-100 truncate">
                {post.farmer.farmName || post.farmer.fullName}
              </span>
            )}
            {post.farmer.isVerified && (
              <span
                title={t('social.verifiedFarmer')}
                className="inline-flex items-center gap-0.5 text-emerald-700 dark:text-emerald-400 text-xs font-medium"
              >
                <BadgeCheck className="h-4 w-4" aria-label={t('social.verifiedFarmer')} />
              </span>
            )}
            {categoryLabel && (
              <span className="inline-flex items-center rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/80 dark:border-emerald-800 px-2 py-0.5 text-[11px] font-medium text-emerald-800 dark:text-emerald-300">
                {categoryLabel}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            <span>{post.farmer.fullName}</span>
            <span>•</span>
            <time dateTime={post.createdAt} title={new Date(post.createdAt).toLocaleString()}>
              {formatRelativeTime(post.createdAt, t as never, language)}
            </time>
            {post.updatedAt !== post.createdAt && (
              <>
                <span>•</span>
                <span className="italic">{t('social.edited')}</span>
              </>
            )}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-1 shrink-0">
        {isOwner && (
          <>
            {onEdit && (
              <button
                type="button"
                onClick={onEdit}
                aria-label={t('social.editPost')}
                className="p-1.5 rounded-lg text-zinc-500 hover:text-emerald-700 hover:bg-emerald-50 dark:text-zinc-400 dark:hover:text-emerald-300 dark:hover:bg-zinc-800 transition-colors"
              >
                <Pencil className="h-4 w-4" />
              </button>
            )}
            {onDelete && (
              <button
                type="button"
                onClick={onDelete}
                aria-label={t('social.deletePost')}
                className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-600 hover:bg-rose-50 dark:text-zinc-400 dark:hover:text-rose-400 dark:hover:bg-zinc-800 transition-colors"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </>
        )}
        {!isOwner && canReport && onReport && (
          <button
            type="button"
            onClick={onReport}
            aria-label={t('social.reportPost')}
            title={t('social.reportPost')}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-amber-600 hover:bg-amber-50 dark:hover:text-amber-400 dark:hover:bg-zinc-800 transition-colors"
          >
            <Flag className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  );
}
