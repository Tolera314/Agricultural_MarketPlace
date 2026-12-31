'use client';

import React from 'react';
import { NotificationsCenterPage } from '@/components/notifications/NotificationsCenterPage';

export default function SuperadminNotificationsPage() {
  return (
    <NotificationsCenterPage
      title="Superadmin Notifications"
      subtitle="Governance alerts, security escalations, KYC submissions, and marketplace audit notifications."
    />
  );
}
