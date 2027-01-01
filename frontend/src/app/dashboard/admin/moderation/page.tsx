'use client';

import React, { useState } from 'react';
import { ShieldAlert, Star } from 'lucide-react';
import { AdminReportManagement } from '@/components/moderation/AdminReportManagement';
import { AdminReviewModeration } from '@/components/moderation/AdminReviewModeration';

export default function AdminModerationPage() {
  const [activeTab, setActiveTab] = useState<'reports' | 'reviews'>('reports');

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#142E24] dark:text-[#E6F0EB] font-display">
            Safety Reports &amp; Content Moderation
          </h1>
          <p className="text-sm font-medium text-gray-500 dark:text-gray-400 mt-0.5">
            Review confidential safety reports targeting farmers, delivery workers, posts, comments, and customer reviews.
          </p>
        </div>

        <div className="inline-flex rounded-xl border border-[#DCE8E0] dark:border-[#1E3A2F] bg-white dark:bg-[#0A2218] p-1 gap-1 self-start">
          <button
            type="button"
            onClick={() => setActiveTab('reports')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              activeTab === 'reports'
                ? 'bg-[#075C3B] text-white'
                : 'text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-[#112A1F]'
            }`}
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>Safety Reports</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('reviews')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              activeTab === 'reviews'
                ? 'bg-[#075C3B] text-white'
                : 'text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-[#112A1F]'
            }`}
          >
            <Star className="w-3.5 h-3.5" />
            <span>Customer Reviews</span>
          </button>
        </div>
      </div>

      {activeTab === 'reports' ? <AdminReportManagement /> : <AdminReviewModeration />}
    </div>
  );
}
