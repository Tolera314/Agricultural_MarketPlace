'use client';

import React from 'react';
import { Menu } from 'lucide-react';
import { useDashboardSidebar } from '@/context/SidebarContext';
import { FarmerHeaderControls } from '@/components/farmer/FarmerHeaderControls';
import { NotificationsCenterPage } from '@/components/notifications/NotificationsCenterPage';

export default function FarmerNotificationsPage(props: any) {
  const { openSidebar } = useDashboardSidebar();
  const onOpenSidebar = props?.onOpenSidebar || openSidebar;

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      <header className="shrink-0 bg-white dark:bg-[#0D2118] border-b border-gray-100 dark:border-white/5 px-4 sm:px-6 h-16 flex items-center justify-between gap-4 shadow-sm">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onOpenSidebar}
            className="lg:hidden p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-white/5 text-gray-500 dark:text-gray-400 transition-colors cursor-pointer"
            aria-label="Open sidebar"
          >
            <Menu className="w-5 h-5" />
          </button>
          <span className="text-sm font-extrabold text-[#122D21] dark:text-[#E8F4ED]">
            Farm Alerts &amp; Notifications
          </span>
        </div>

        <FarmerHeaderControls />
      </header>

      <main className="flex-1 overflow-y-auto p-4 sm:p-6">
        <NotificationsCenterPage
          title="Farm Notifications"
          subtitle="Customer orders, direct messages, courier pickups, payout transfers, and farm post activity."
        />
      </main>
    </div>
  );
}
