'use client';

import React from 'react';
import { LayoutDashboard, Settings, User } from 'lucide-react';
import { LanguageSelector } from '@/components/layout/LanguageSelector';
import { NotificationBellMenu } from '@/components/layout/NotificationBellMenu';
import { ProfileAvatarMenu } from '@/components/layout/ProfileAvatarMenu';
import { useAuth } from '@/context/AuthContext';
import { useT } from '@/context/LanguageContext';
import { getCachedUserProfile, logout } from '@/lib/auth';

interface FarmerHeaderControlsProps {
  farmerName?: string;
  onSelectPage?: (page: string) => void;
}

export function FarmerHeaderControls({
  farmerName,
  onSelectPage,
}: FarmerHeaderControlsProps) {
  const { user } = useAuth();
  const t = useT();
  const cachedUser = getCachedUserProfile();
  const resolvedName = farmerName || user?.fullName || cachedUser?.fullName || 'Farmer';

  return (
    <div className="flex items-center gap-2 sm:gap-3 shrink-0">
      <NotificationBellMenu
        size="sm"
        viewAllHref="/dashboard/farmer/notifications"
      />
      <LanguageSelector />
      <ProfileAvatarMenu
        name={resolvedName}
        subtitle={user?.phone || user?.email || undefined}
        badge={t('footer.farmerPortal')}
        avatarUrl={(user as any)?.avatarUrl}
        size="sm"
        ariaLabel={t('header.userMenuAria')}
        actions={[
          {
            label: t('nav.overview'),
            icon: LayoutDashboard,
            href: onSelectPage ? undefined : '/dashboard/farmer',
            onClick: onSelectPage ? () => onSelectPage('dashboard') : undefined,
          },
          {
            label: t('farmer.nav.farmProfile'),
            icon: User,
            href: onSelectPage ? undefined : '/dashboard/farmer/profile',
            onClick: onSelectPage ? () => onSelectPage('profile') : undefined,
          },
          {
            label: t('nav.settings'),
            icon: Settings,
            href: onSelectPage ? undefined : '/dashboard/farmer/settings',
            onClick: onSelectPage ? () => onSelectPage('settings') : undefined,
          },
        ]}
        onSignOut={() => logout()}
        signOutLabel={t('nav.signOut')}
      />
    </div>
  );
}
