'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { RouteGuard } from '@/components/auth/RouteGuard';
import { useAuth } from '@/context/AuthContext';
import { Header } from '@/components/layout/Header';
import { NotificationsCenterPage } from '@/components/notifications/NotificationsCenterPage';

function getPortalHref(role?: string) {
  switch (String(role || '').toUpperCase()) {
    case 'ADMIN':
      return '/dashboard/admin';
    case 'SUPERADMIN':
      return '/dashboard/superadmin';
    case 'FARMER':
      return '/dashboard/farmer';
    case 'DELIVERY_WORKER':
      return '/dashboard/worker';
    default:
      return '/dashboard/buyer';
  }
}

function SharedNotificationsInner() {
  const { user } = useAuth();
  const portalHref = getPortalHref(user?.role);

  return (
    <div className="min-h-screen bg-[#F4F7F5] dark:bg-[#07130D] flex flex-col">
      <Header />
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
        <div className="mb-4">
          <Link
            href={portalHref}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[#075C3B] dark:text-[#34D399] hover:underline"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Dashboard</span>
          </Link>
        </div>
        <NotificationsCenterPage />
      </main>
    </div>
  );
}

export default function SharedDashboardNotificationsPage() {
  return (
    <RouteGuard allowedRoles={['BUYER', 'FARMER', 'DELIVERY_WORKER', 'ADMIN', 'SUPERADMIN']}>
      <SharedNotificationsInner />
    </RouteGuard>
  );
}
