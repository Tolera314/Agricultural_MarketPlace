'use client';

import React from 'react';
import { RouteGuard } from '@/components/auth/RouteGuard';

export default function TransportLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <RouteGuard allowedRoles={['TRANSPORT_PROVIDER', 'DELIVERY_WORKER', 'ADMIN', 'SUPERADMIN']}>
      {children}
    </RouteGuard>
  );
}
