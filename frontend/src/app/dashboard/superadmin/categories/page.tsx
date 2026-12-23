'use client';

import React from 'react';
import { CategoryManagementPanel } from '@/components/admin/CategoryManagementPanel';

export default function SuperadminCategoriesPage() {
  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-[1440px] mx-auto w-full">
      <CategoryManagementPanel mode="superadmin" />
    </div>
  );
}
