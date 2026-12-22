'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Loader2, Send } from 'lucide-react';
import { socialApi, type PostCommentItem } from '@/lib/socialApi';
import { getHumanReadableErrorMessage } from '@/lib/errorHandler';
import { CommentItem } from './CommentItem';
import { useT } from '@/context/LanguageContext';

interface CommentSectionProps {
  postId: string;
  postOwnerId: string;
  initialComments: PostCommentItem[];
  totalCount: number;
  viewerId: string | null;
  viewerRole?: string | null;
  onCommentCountChange?: (newCount: number) => void;
  onReportComment: (comment: PostCommentItem) => void;
  expanded?: boolean;
}

export function CommentSection({
  postId,
  postOwnerId,
  initialComments,
  totalCount,
  viewerId,
  viewerRole,
  onCommentCountChange,
  onReportComment,
  expanded = false,
}: CommentSectionProps) {
  const t = useT();
  const [comments, setComments] = useState<PostCommentItem[]>(initialComments);
  const [count, setCount] = useState<number>(totalCount);
  const [allLoaded, setAllLoaded] = useState<boolean>(totalCount <= initialComments.length);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState<boolean>(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const [draft, setDraft] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function loadAllComments(cursorArg: string | null = null) {
    setLoadingMore(true);
    setError(null);
    try {
      const page = await socialApi.getComments(postId, { cursor: cursorArg, limit: 10 });
      setComments((prev) => {
        const base = cursorArg ? prev : [];
        const map = new Map<string, PostCommentItem>();
        for (const item of [...base, ...page.items]) {
          map.set(item.id, item);
        }
        return Array.from(map.values());
      });
      setNextCursor(page.nextCursor);
      setHasMore(page.hasMore);
      setAllLoaded(true);
    } catch (err: any) {
      setError(getHumanReadableErrorMessage(err, t('social.loadCommentsError')));
    } finally {
      setLoadingMore(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!viewerId) return;
    const text = draft.trim();
    if (!text) {
      setError(t('social.commentRequired'));
      return;
    }
    if (text.length > 1000) {
      setError(t('social.commentTooLong'));
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await socialApi.addComment(postId, text);
      setDraft('');
      setComments((prev) => {
        if (prev.some((c) => c.id === res.comment.id)) return prev;
        return [...prev, res.comment];
      });
      setCount(res.commentCount);
      onCommentCountChange?.(res.commentCount);
    } catch (err: any) {
      setError(getHumanReadableErrorMessage(err, t('social.postCommentError')));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(commentId: string) {
    setError(null);
    try {
      const res = await socialApi.deleteComment(commentId);
      setComments((prev) => prev.filter((c) => c.id !== commentId));
      setCount(res.commentCount);
      onCommentCountChange?.(res.commentCount);
    } catch (err: any) {
      setError(getHumanReadableErrorMessage(err, t('social.deleteCommentError')));
    }
  }

  const isAdmin = viewerRole === 'ADMIN' || viewerRole === 'SUPERADMIN';
  const showViewAllButton = (!allLoaded && count > comments.length) || (allLoaded && hasMore);

  return (
    <div className="mt-3 pt-2 border-t border-zinc-100 dark:border-zinc-800 space-y-2">
      {showViewAllButton && (
        <button
          type="button"
          onClick={() => loadAllComments(allLoaded ? nextCursor : null)}
          disabled={loadingMore}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 hover:text-emerald-800 dark:text-emerald-400 dark:hover:text-emerald-300"
        >
          {loadingMore && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          {allLoaded ? t('social.loadMoreComments') : t('social.viewAllComments', { count: String(count) })}
        </button>
      )}

      {comments.length > 0 && (
        <div className="space-y-1">
          {comments.map((comment) => {
            const canDelete = Boolean(
              viewerId && (comment.authorId === viewerId || postOwnerId === viewerId || isAdmin)
            );
            const canReport = Boolean(viewerId && comment.authorId !== viewerId);
            return (
              <CommentItem
                key={comment.id}
                comment={comment}
                canDelete={canDelete}
                canReport={canReport}
                onDelete={handleDelete}
                onReport={onReportComment}
              />
            );
          })}
        </div>
      )}

      {expanded && comments.length === 0 && (
        <p className="text-xs text-zinc-500 dark:text-zinc-400 py-1">
          {t('social.noComments')}
        </p>
      )}

      {error && (
        <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">
          {error}
        </p>
      )}

      {viewerId ? (
        expanded && (
          <form onSubmit={handleSubmit} className="flex items-center gap-2 pt-1">
            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              maxLength={1000}
              disabled={submitting}
              placeholder={t('social.commentPlaceholder')}
              aria-label={t('social.writeComment')}
              className="flex-1 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-xs sm:text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:border-emerald-600 focus:bg-white dark:focus:bg-zinc-900 focus:outline-none"
            />
            <button
              type="submit"
              disabled={submitting || !draft.trim()}
              aria-label={t('social.submitComment')}
              className="inline-flex items-center justify-center rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 px-3 py-2 text-white transition-colors"
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            </button>
          </form>
        )
      ) : (
        expanded && (
          <div className="text-xs text-zinc-500 dark:text-zinc-400 pt-1">
            <Link href="/login" className="font-medium text-emerald-700 hover:underline dark:text-emerald-400">
              {t('auth.required.signIn')}
            </Link>{' '}
            {t('social.signInToInteract')}
          </div>
        )
      )}
    </div>
  );
}
