'use client';

import React, { useState } from 'react';
import { Trash2, Flag, BadgeCheck } from 'lucide-react';
import { resolveBackendMediaUrl, type PostCommentItem } from '@/lib/socialApi';
import { formatRelativeTime } from './PostHeader';
import { useT, useOptionalLanguage } from '@/context/LanguageContext';

interface CommentItemProps {
  comment: PostCommentItem;
  canDelete: boolean;
  canReport: boolean;
  onDelete: (commentId: string) => Promise<void> | void;
  onReport: (comment: PostCommentItem) => void;
}

export function CommentItem({
  comment,
  canDelete,
  canReport,
  onDelete,
  onReport,
}: CommentItemProps) {
  const t = useT();
  const language = useOptionalLanguage()?.language ?? 'en';
  const [deleting, setDeleting] = useState(false);
  const avatarSrc = resolveBackendMediaUrl(comment.author.avatarUrl);
  const initials = (comment.author.fullName || 'U')
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');

  async function handleDelete() {
    setDeleting(true);
    try {
      await onDelete(comment.id);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="flex items-start gap-2.5 py-2">
      {avatarSrc ? (
        <img
          src={avatarSrc}
          alt={comment.author.fullName}
          className="h-7 w-7 rounded-full object-cover border border-zinc-200 dark:border-zinc-700 shrink-0 mt-0.5"
        />
      ) : (
        <div className="h-7 w-7 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 flex items-center justify-center text-[11px] font-semibold shrink-0 mt-0.5">
          {initials || 'U'}
        </div>
      )}

      <div className="flex-1 min-w-0 rounded-xl bg-zinc-50 dark:bg-zinc-800/70 px-3 py-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 flex-wrap min-w-0">
            <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
              {comment.author.fullName}
            </span>
            {comment.author.isVerifiedFarmer && (
              <BadgeCheck className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
            )}
            <span className="text-[11px] text-zinc-400">•</span>
            <time className="text-[11px] text-zinc-500 dark:text-zinc-400" dateTime={comment.createdAt}>
              {formatRelativeTime(comment.createdAt, t as never, language)}
            </time>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {canDelete && (
              <button
                type="button"
                onClick={handleDelete}
                disabled={deleting}
                aria-label={t('social.deleteComment')}
                className="p-1 rounded text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
            {canReport && (
              <button
                type="button"
                onClick={() => onReport(comment)}
                aria-label={t('social.reportComment')}
                className="p-1 rounded text-zinc-400 hover:text-amber-600 dark:hover:text-amber-400"
              >
                <Flag className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
        <p className="mt-1 text-xs sm:text-sm text-zinc-700 dark:text-zinc-200 whitespace-pre-line break-words">
          {comment.content}
        </p>
      </div>
    </div>
  );
}
