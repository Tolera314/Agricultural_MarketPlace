import React, { useMemo } from 'react';
import { Redirect, Tabs } from 'expo-router';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../contexts/LanguageContext';
import { useTabBadges } from '../../hooks/useTabBadges';
import { DashboardSkeleton } from '../../components/dashboard';
import { FloatingTabBar, type FloatingTabItemConfig } from '../../components/FloatingTabBar';
import { homeRouteForRole } from '../index';

export default function DriverLayout() {
  const { user, isLoading } = useAuth();
  const { t } = useLanguage();
  const badges = useTabBadges('DELIVERY_WORKER');

  const tabItems = useMemo<readonly FloatingTabItemConfig[]>(
    () => [
      {
        name: 'dashboard',
        label: t('nav.home', 'Home'),
        icon: 'home-outline',
        activeIcon: 'home',
      },
      {
        name: 'intercity',
        label: t('nav.freight', 'Freight'),
        icon: 'bus-outline',
        activeIcon: 'bus',
      },
      {
        name: 'deliveries',
        label: t('nav.trips', 'Trips'),
        icon: 'bicycle-outline',
        activeIcon: 'bicycle',
        badgeCount: badges.activeDeliveries,
        isCenter: true,
        accessibilityLabel: t('nav.deliveries', 'Active Deliveries'),
      },
      {
        name: 'earnings',
        label: t('nav.earnings', 'Earnings'),
        icon: 'wallet-outline',
        activeIcon: 'wallet',
      },
      {
        name: 'profile',
        label: t('nav.profile', 'Profile'),
        icon: 'person-outline',
        activeIcon: 'person',
      },
    ],
    [badges.activeDeliveries, t]
  );

  if (isLoading) return <DashboardSkeleton />;
  if (!user) return <Redirect href="/(auth)/login" />;
  if (
    user.onboardingStatus === 'PENDING_ROLE' ||
    user.onboardingStatus === 'IN_PROGRESS' ||
    user.role !== 'DELIVERY_WORKER'
  ) {
    return <Redirect href={homeRouteForRole(user.role, user.onboardingStatus)} />;
  }

  return (
    <Tabs
      screenOptions={{ headerShown: false }}
      tabBar={(props) => <FloatingTabBar {...props} items={tabItems} />}
    >
      <Tabs.Screen name="dashboard" options={{ title: t('nav.home', 'Home') }} />
      <Tabs.Screen name="intercity" options={{ title: t('nav.freight', 'Freight') }} />
      <Tabs.Screen name="deliveries" options={{ title: t('nav.trips', 'Trips') }} />
      <Tabs.Screen name="earnings" options={{ title: t('nav.earnings', 'Earnings') }} />
      <Tabs.Screen name="profile" options={{ title: t('nav.profile', 'Profile') }} />
      <Tabs.Screen name="incidents" options={{ href: null }} />
      <Tabs.Screen name="notifications" options={{ href: null }} />
    </Tabs>
  );
}
