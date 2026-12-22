'use client';

import React, { useState, useEffect } from 'react';
import { Loader2, Check, X } from 'lucide-react';
import {
  socialApi,
  ACTIVITY_CATEGORY_LABELS,
  type ActivityCategory,
  type FarmerPostItem,
  type PostCommentItem,
} from '@/lib/socialApi';
import { getHumanReadableErrorMessage } from '@/lib/errorHandler';
import { PostHeader } from './PostHeader';
import { PostContent } from './PostContent';
import { PostActions } from './PostActions';
import { CommentSection } from './CommentSection';
import { useT } from '@/context/LanguageContext';

interface PostCardProps {
  post: FarmerPostItem;
  viewerId: string | null;
  viewerRole?: string | null;
  linkToFarmer?: boolean;
  onPostUpdated?: (updated: FarmerPostItem) => void;
  onPostDeleted?: (postId: string) => void;
  onReportPost?: (post: FarmerPostItem) => void;
  onReportComment?: (comment: PostCommentItem) => void;
}

export function PostCard({
  post,
  viewerId,
  viewerRole,
  linkToFarmer = true,
  onPostUpdated,
  onPostDeleted,
  onReportPost,
  onReportComment,
}: PostCardProps) {
  const t = useT();
  const [likeCount, setLikeCount] = useState(post.likeCount);
  const [viewerHasLiked, setViewerHasLiked] = useState(post.viewerHasLiked);
  const [commentCount, setCommentCount] = useState(post.commentCount);
  const [commentsExpanded, setCommentsExpanded] = useState(post.recentComments.length > 0);
  const [likePending, setLikePending] = useState(false);

  const [editing, setEditing] = useState(false);
  const [editText, setEditText] = useState(post.textContent || '');
  const [editCategory, setEditCategory] = useState<ActivityCategory | ''>(
    post.activityCategory || ''
  );
  const [savingEdit, setSavingEdit] = useState(false);

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);

  useEffect(() => {
    setLikeCount(post.likeCount);
    setViewerHasLiked(post.viewerHasLiked);
    setCommentCount(post.commentCount);
  }, [post.id, post.likeCount, post.viewerHasLiked, post.commentCount]);

  const isOwner = Boolean(viewerId && viewerId === post.farmerId);
  const canReport = Boolean(viewerId && viewerId !== post.farmerId);

  async function handleToggleLike() {
    if (!viewerId) {
      setFeedbackError(t('social.signInToLike'));
      return;
    }
    if (likePending) return;

    const prevLiked = viewerHasLiked;
    const prevCount = likeCount;
    const nextLiked = !prevLiked;
    const nextCount = Math.max(0, prevCount + (nextLiked ? 1 : -1));

    setFeedbackError(null);
    setViewerHasLiked(nextLiked);
    setLikeCount(nextCount);
    setLikePending(true);

    try {
      const res = await socialApi.toggleLike(post.id);
      setViewerHasLiked(res.liked);
      setLikeCount(res.likeCount);
      onPostUpdated?.({
        ...post,
        viewerHasLiked: res.liked,
        likeCount: res.likeCount,
        commentCount,
      });
    } catch (err: any) {
      setViewerHasLiked(prevLiked);
      setLikeCount(prevCount);
      setFeedbackError(
        getHumanReadableErrorMessage(err, t('social.likeError'))
      );
    } finally {
      setLikePending(false);
    }
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = editText.trim();
    if (post.contentType === 'TEXT' && !cleaned) {
      setFeedbackError(t('social.emptyTextError'));
      return;
    }

    setSavingEdit(true);
    setFeedbackError(null);
    try {
      const updated = await socialApi.updatePost(post.id, {
        textContent: cleaned || null,
        activityCategory: (editCategory || null) as ActivityCategory | null,
      });
      setEditing(false);
      onPostUpdated?.(updated);
    } catch (err: any) {
      setFeedbackError(getHumanReadableErrorMessage(err, t('social.updatePostError')));
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleDelete() {
    setDeleting(true);
    setFeedbackError(null);
    try {
      await socialApi.deletePost(post.id);
      onPostDeleted?.(post.id);
    } catch (err: any) {
      setFeedbackError(getHumanReadableErrorMessage(err, t('social.deletePostError')));
      setDeleting(false);
    }
  }

  return (
    <article className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 sm:p-5 shadow-xs transition-shadow hover:shadow-sm">
      <PostHeader
        post={post}
        isOwner={isOwner}
        canReport={canReport}
        linkToFarmer={linkToFarmer}
        onEdit={() => {
          setEditText(post.textContent || '');
          setEditCategory(post.activityCategory || '');
          setEditing((prev) => !prev);
          setConfirmDelete(false);
          setFeedbackError(null);
        }}
        onDelete={() => {
          setConfirmDelete((prev) => !prev);
          setEditing(false);
          setFeedbackError(null);
        }}
        onReport={() => onReportPost?.(post)}
      />

      {confirmDelete && (
        <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 dark:border-rose-900/60 dark:bg-rose-950/30 p-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs sm:text-sm text-rose-800 dark:text-rose-200 font-medium">
            {t('social.deleteConfirm')}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setConfirmDelete(false)}
              disabled={deleting}
              className="px-3 py-1 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-medium text-zinc-700 dark:text-zinc-200"
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              onClick={handleDelete}
              disabled={deleting}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium"
            >
              {deleting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {t('social.deletePostBtn')}
            </button>
          </div>
        </div>
      )}

      {editing ? (
        <form onSubmit={handleSaveEdit} className="mt-3 space-y-3 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/30 dark:bg-emerald-950/20 p-3.5">
          <div>
            <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
              {t('social.activityCategory')}
            </label>
            <select
              value={editCategory}
              onChange={(e) => setEditCategory(e.target.value as ActivityCategory | '')}
              disabled={savingEdit}
              className="w-full rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-1.5 text-sm text-zinc-900 dark:text-zinc-100"
            >
              <option value="">{t('social.generalActivity')}</option>
              {Object.entries(ACTIVITY_CATEGORY_LABELS).map(([k]) => (
                <option key={k} value={k}>
                  {t(`social.cat.${k}` as never, ACTIVITY_CATEGORY_LABELS[k as ActivityCategory])}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
              {t('social.updateDescription')}
            </label>
            <textarea
              rows={3}
              maxLength={1500}
              value={editText}
              onChange={(e) => setEditText(e.target.value)}
              disabled={savingEdit}
              className="w-full rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditing(false)}
              disabled={savingEdit}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-300"
            >
              <X className="h-3.5 w-3.5" />
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              disabled={savingEdit}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium"
            >
              {savingEdit ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
              {t('social.saveChanges')}
            </button>
          </div>
        </form>
      ) : (
        <PostContent post={post} />
      )}

      {feedbackError && (
        <div role="alert" className="mt-2.5 text-xs text-rose-600 dark:text-rose-400">
          {feedbackError}
        </div>
      )}

      <PostActions
        likeCount={likeCount}
        commentCount={commentCount}
        viewerHasLiked={viewerHasLiked}
        canInteract={Boolean(viewerId)}
        canReport={canReport}
        commentsExpanded={commentsExpanded}
        onToggleLike={handleToggleLike}
        onToggleComments={() => setCommentsExpanded((prev) => !prev)}
        onReport={() => onReportPost?.(post)}
      />

      {(commentsExpanded || post.recentComments.length > 0) && (
        <CommentSection
          postId={post.id}
          postOwnerId={post.farmerId}
          initialComments={post.recentComments}
          totalCount={commentCount}
          viewerId={viewerId}
          viewerRole={viewerRole}
          expanded={commentsExpanded}
          onCommentCountChange={(next) => setCommentCount(next)}
          onReportComment={(c) => onReportComment?.(c)}
        />
      )}
    </article>
  );
}
