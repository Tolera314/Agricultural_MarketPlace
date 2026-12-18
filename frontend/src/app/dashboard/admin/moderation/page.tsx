'use client';

import React from 'react';
import { AdminReportManagement } from '@/components/moderation/AdminReportManagement';

export default function AdminModerationPage() {
  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#142E24] dark:text-[#E6F0EB] font-display">
          Safety Reports & Content Moderation
        </h1>
        <p className="text-sm font-medium text-gray-500 dark:text-gray-400 mt-0.5">
          Review private customer reports targeting farmers, delivery workers, farm posts, and comments.
        </p>
      </div>

      <AdminReportManagement />
    </div>
  );
}
