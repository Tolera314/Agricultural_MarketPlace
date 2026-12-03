'use client';

import React from 'react';
import MyProductsContent from '@/components/farmer/MyProductsContent';
import { useDashboardSidebar } from '@/context/SidebarContext';

export default function FarmerProductsPage(props: any) {
  const { openSidebar } = useDashboardSidebar();
  const onOpenSidebar = props?.onOpenSidebar || openSidebar;
  return (
    <MyProductsContent
      onOpenSidebar={onOpenSidebar}
    />
  );
}
