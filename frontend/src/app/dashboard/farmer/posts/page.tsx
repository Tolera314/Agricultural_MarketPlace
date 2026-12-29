'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { Menu, Sprout, ExternalLink, Loader2 } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useDashboardSidebar } from '@/context/SidebarContext';
import { farmerApi } from '@/lib/farmerApi';
import type { FarmerPostItem } from '@/lib/socialApi';
import { PostComposer } from '@/components/social/PostComposer';
import { PostList } from '@/components/social/PostList';
import { FarmerHeaderControls } from '@/components/farmer/FarmerHeaderControls';

export default function FarmerPostsPage(props: any) {
  const { user } = useAuth();
  const { openSidebar } = useDashboardSidebar();
  const onOpenSidebar = props?.onOpenSidebar || openSidebar;

  const [isVerified, setIsVerified] = useState(false);
  const [verificationStatus, setVerificationStatus] = useState<string>('PENDING');
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [latestCreatedPost, setLatestCreatedPost] = useState<FarmerPostItem | null>(null);

  useEffect(() => {
    let active = true;
    async function loadProfile() {
      try {
        const res = await farmerApi.getDashboard();
        if (!active) return;
        const prof = res?.data?.profile;
        setIsVerified(Boolean(prof?.isVerified));
        setVerificationStatus(prof?.verificationStatus || 'PENDING');
      } catch {
        // Handled cleanly by composer gate
      } finally {
        if (active) setLoadingProfile(false);
      }
    }
    loadProfile();
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="flex-1 flex flex-col overflow-hidden bg-[#F4F6F5] dark:bg-[#0B1512]">
      <header className="shrink-0 bg-white dark:bg-[#0D2118] border-b border-gray-100 dark:border-white/5 px-4 sm:px-6 h-16 flex items-center justify-between shadow-sm">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onOpenSidebar}
            aria-label="Open navigation menu"
            className="lg:hidden p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-white/5 text-gray-500 dark:text-gray-400 transition-colors cursor-pointer"
          >
            <Menu className="w-5 h-5" />
          </button>
          <div>
            <h1 className="text-lg font-extrabold text-[#173F35] dark:text-white flex items-center gap-2">
              <Sprout className="w-5 h-5 text-emerald-600" />
              Farm Activity Posts
            </h1>
            <p className="text-xs text-gray-500 dark:text-gray-400 hidden sm:block">
              Publish daily crop updates, harvest progress, and farm photos visible on your public profile
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          {user?.id && (
            <Link
              href={`/farmers/${encodeURIComponent(user.id)}`}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50"
            >
              <span>Public Profile</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </Link>
          )}
          <FarmerHeaderControls />
        </div>
      </header>

      <main className="flex-1 overflow-y-auto p-4 sm:p-6">
        <div className="max-w-3xl mx-auto space-y-6">
          {loadingProfile ? (
            <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-8 flex items-center justify-center gap-2 text-xs text-zinc-500">
              <Loader2 className="h-4 w-4 animate-spin text-emerald-600" />
              <span>Loading farm verification status...</span>
            </div>
          ) : (
            <PostComposer
              isVerified={isVerified}
              verificationStatus={verificationStatus}
              onPostPublished={(post) => setLatestCreatedPost(post)}
            />
          )}

          <div className="space-y-3">
            <h2 className="text-sm font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Your Published Updates
            </h2>
            <PostList
              mode="farmer-owner"
              viewerId={user?.id ?? null}
              viewerRole={user?.role ?? 'FARMER'}
              externalNewPost={latestCreatedPost}
            />
          </div>
        </div>
      </main>
    </div>
  );
}
