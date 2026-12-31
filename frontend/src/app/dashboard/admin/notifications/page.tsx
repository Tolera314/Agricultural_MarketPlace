'use client';

import React from 'react';
import { NotificationsCenterPage } from '@/components/notifications/NotificationsCenterPage';

export default function AdminNotificationsPage() {
  return (
    <NotificationsCenterPage
      title="Admin Notifications"
      subtitle="Real-time alerts for KYC verifications, withdrawal transfers, COD reconciliations, reports, and support tickets."
    />
  );
}
