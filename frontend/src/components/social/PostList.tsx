'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { RefreshCw, Sprout, Loader2 } from 'lucide-react';
import {
  socialApi,
  type FarmerPostItem,
  type PostCommentItem,
} from '@/lib/socialApi';
import { getHumanReadableErrorMessage } from '@/lib/errorHandler';
import { PostCard } from './PostCard';
import { ReportDialog, type ReportTargetPayload } from '../moderation/ReportDialog';

interface PostListProps {
  mode: 'farmer-public' | 'farmer-owner';
  farmerId?: string;
  viewerId: string | null;
  viewerRole?: string | null;
  externalNewPost?: FarmerPostItem | null;
  pageSize?: number;
}

function mergeUniquePosts(existing: FarmerPostItem[], incoming: FarmerPostItem[], prepend = false): FarmerPostItem[] {
  const map = new Map<string, FarmerPostItem>();
  const ordered = prepend ? [...incoming, ...existing] : [...existing, ...incoming];
  for (const item of ordered) {
    map.set(item.id, item);
  }
  return Array.from(map.values());
}

export function PostList({
  mode,
  farmerId,
  viewerId,
  viewerRole,
  externalNewPost,
  pageSize = 6,
}: PostListProps) {
  const [posts, setPosts] = useState<FarmerPostItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reportTarget, setReportTarget] = useState<ReportTargetPayload | null>(null);

  const fetchInitial = useCallback(async () => {
    if (mode === 'farmer-public' && !farmerId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const page =
        mode === 'farmer-owner'
          ? await socialApi.getMyPosts({ limit: pageSize })
          : await socialApi.getFarmerPosts(farmerId!, { limit: pageSize });
      setPosts(page.items);
      setNextCursor(page.nextCursor);
      setHasMore(page.hasMore);
    } catch (err: any) {
      setError(getHumanReadableErrorMessage(err, 'Unable to load farm activity posts.'));
    } finally {
      setLoading(false);
    }
  }, [mode, farmerId, pageSize]);

  useEffect(() => {
    fetchInitial();
  }, [fetchInitial]);

  useEffect(() => {
    if (externalNewPost) {
      setPosts((prev) => mergeUniquePosts(prev, [externalNewPost], true));
    }
  }, [externalNewPost]);

  async function handleLoadMore() {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    setError(null);
    try {
      const page =
        mode === 'farmer-owner'
          ? await socialApi.getMyPosts({ cursor: nextCursor, limit: pageSize })
          : await socialApi.getFarmerPosts(farmerId!, { cursor: nextCursor, limit: pageSize });
      setPosts((prev) => mergeUniquePosts(prev, page.items, false));
      setNextCursor(page.nextCursor);
      setHasMore(page.hasMore);
    } catch (err: any) {
      setError(getHumanReadableErrorMessage(err, 'Unable to load more posts. Please try again.'));
    } finally {
      setLoadingMore(false);
    }
  }

  function handlePostUpdated(updated: FarmerPostItem) {
    setPosts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
  }

  function handlePostDeleted(postId: string) {
    setPosts((prev) => prev.filter((p) => p.id !== postId));
  }

  function handleReportPost(post: FarmerPostItem) {
    setReportTarget({
      targetType: 'POST',
      targetId: post.id,
      targetLabel: `Post by ${post.farmer.farmName || post.farmer.fullName}`,
    });
  }

  function handleReportComment(comment: PostCommentItem) {
    setReportTarget({
      targetType: 'COMMENT',
      targetId: comment.id,
      targetLabel: `Comment by ${comment.author.fullName}`,
    });
  }

  if (loading) {
    return (
      <div className="space-y-4">
        {[1, 2].map((i) => (
          <div
            key={i}
            className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 animate-pulse space-y-3"
          >
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-full bg-zinc-200 dark:bg-zinc-800" />
              <div className="space-y-1.5 flex-1">
                <div className="h-3.5 w-36 rounded bg-zinc-200 dark:bg-zinc-800" />
                <div className="h-3 w-24 rounded bg-zinc-200 dark:bg-zinc-800" />
              </div>
            </div>
            <div className="h-4 w-full rounded bg-zinc-200 dark:bg-zinc-800" />
            <div className="h-4 w-3/4 rounded bg-zinc-200 dark:bg-zinc-800" />
          </div>
        ))}
      </div>
    );
  }

  if (error && posts.length === 0) {
    return (
      <div className="rounded-2xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 p-6 text-center space-y-3">
        <p className="text-sm text-rose-700 dark:text-rose-300">{error}</p>
        <button
          type="button"
          onClick={fetchInitial}
          className="inline-flex items-center gap-2 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 px-4 py-2 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Try again
        </button>
      </div>
    );
  }

  if (posts.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-zinc-300 dark:border-zinc-800 bg-zinc-50/60 dark:bg-zinc-900/40 p-8 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400">
          <Sprout className="h-6 w-6" />
        </div>
        <h3 className="mt-3 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
          No posts have been published yet.
        </h3>
        <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
          {mode === 'farmer-owner'
            ? 'Share updates about planting, irrigation, crop health, or upcoming harvests to build buyer trust.'
            : 'Check back soon for daily field activities and harvest updates from this farmer.'}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {posts.map((post) => (
        <PostCard
          key={post.id}
          post={post}
          viewerId={viewerId}
          viewerRole={viewerRole}
          linkToFarmer={mode !== 'farmer-public'}
          onPostUpdated={handlePostUpdated}
          onPostDeleted={handlePostDeleted}
          onReportPost={handleReportPost}
          onReportComment={handleReportComment}
        />
      ))}

      {error && (
        <div role="alert" className="text-center text-xs text-rose-600 dark:text-rose-400">
          {error}
        </div>
      )}

      {hasMore && (
        <div className="flex justify-center pt-2">
          <button
            type="button"
            onClick={handleLoadMore}
            disabled={loadingMore}
            className="inline-flex items-center gap-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-5 py-2.5 text-sm font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 disabled:opacity-50"
          >
            {loadingMore && <Loader2 className="h-4 w-4 animate-spin" />}
            {loadingMore ? 'Loading posts...' : 'Load more posts'}
          </button>
        </div>
      )}

      <ReportDialog
        open={Boolean(reportTarget)}
        target={reportTarget}
        onClose={() => setReportTarget(null)}
      />
    </div>
  );
}
