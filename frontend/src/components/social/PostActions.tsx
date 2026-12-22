'use client';

import React from 'react';
import { Heart, MessageCircle, Flag } from 'lucide-react';
import { useT } from '@/context/LanguageContext';

interface PostActionsProps {
  likeCount: number;
  commentCount: number;
  viewerHasLiked: boolean;
  canInteract: boolean;
  canReport?: boolean;
  onToggleLike: () => void;
  onToggleComments: () => void;
  onReport?: () => void;
  commentsExpanded?: boolean;
}

export function PostActions({
  likeCount,
  commentCount,
  viewerHasLiked,
  canInteract,
  canReport = false,
  onToggleLike,
  onToggleComments,
  onReport,
  commentsExpanded = false,
}: PostActionsProps) {
  const t = useT();
  return (
    <div className="mt-3 pt-2.5 border-t border-zinc-100 dark:border-zinc-800 flex items-center justify-between gap-2">
      <div className="flex items-center gap-1 sm:gap-2">
        <button
          type="button"
          onClick={onToggleLike}
          aria-pressed={viewerHasLiked}
          aria-label={viewerHasLiked ? t('social.unlikeAria', { count: String(likeCount) }) : t('social.likeAria', { count: String(likeCount) })}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition-colors ${
            viewerHasLiked
              ? 'bg-rose-50 text-rose-600 dark:bg-rose-950/40 dark:text-rose-400'
              : 'text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800'
          }`}
        >
          <Heart className={`h-4 w-4 ${viewerHasLiked ? 'fill-current' : ''}`} />
          <span>{likeCount}</span>
          <span className="hidden xs:inline">{likeCount === 1 ? t('social.like') : t('social.likes')}</span>
        </button>

        <button
          type="button"
          onClick={onToggleComments}
          aria-expanded={commentsExpanded}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition-colors ${
            commentsExpanded
              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
              : 'text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800'
          }`}
        >
          <MessageCircle className="h-4 w-4" />
          <span>{commentCount}</span>
          <span>{commentCount === 1 ? t('social.comment') : t('social.comments')}</span>
        </button>
      </div>

      {canInteract && canReport && onReport && (
        <button
          type="button"
          onClick={onReport}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-zinc-500 hover:text-amber-700 hover:bg-amber-50 dark:text-zinc-400 dark:hover:text-amber-400 dark:hover:bg-zinc-800 transition-colors"
        >
          <Flag className="h-3.5 w-3.5" />
          <span>{t('social.report')}</span>
        </button>
      )}
    </div>
  );
}
