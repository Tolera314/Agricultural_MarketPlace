'use client';

import React, { useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { resolveBackendMediaUrl, type FarmerPostItem } from '@/lib/socialApi';

interface PostContentProps {
  post: FarmerPostItem;
}

export function PostContent({ post }: PostContentProps) {
  const [imageError, setImageError] = useState(false);
  const imageSrc = resolveBackendMediaUrl(post.imageUrl);

  return (
    <div className="mt-3 space-y-3">
      {(post.status === 'MODERATED' || post.status === 'HIDDEN') && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 dark:border-amber-900/60 dark:bg-amber-950/30 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold">Not publicly visible:</span>{' '}
            {post.moderationReason || 'This post has been hidden from public view.'}
          </div>
        </div>
      )}

      {post.textContent && (
        <p className="text-sm sm:text-[15px] leading-relaxed text-zinc-800 dark:text-zinc-200 whitespace-pre-line break-words">
          {post.textContent}
        </p>
      )}

      {post.contentType === 'IMAGE' && imageSrc && !imageError && (
        <div className="overflow-hidden rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-950">
          <img
            src={imageSrc}
            alt={post.textContent ? post.textContent.slice(0, 80) : 'Farmer agricultural activity'}
            loading="lazy"
            onError={() => setImageError(true)}
            className="w-full max-h-[440px] object-cover"
          />
        </div>
      )}

      {post.contentType === 'IMAGE' && imageSrc && imageError && (
        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-4 py-6 text-center text-xs text-zinc-500">
          Activity image could not be loaded.
        </div>
      )}
    </div>
  );
}
