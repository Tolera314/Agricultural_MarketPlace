import React, { useMemo } from 'react';
import { Redirect, Tabs } from 'expo-router';
import { useAuth } from '../../contexts/AuthContext';
import { useTabBadges } from '../../hooks/useTabBadges';
import { DashboardSkeleton } from '../../components/dashboard';
import { FloatingTabBar, type FloatingTabItemConfig } from '../../components/FloatingTabBar';
import { homeRouteForRole } from '../index';

export default function DriverLayout() {
  const { user, isLoading } = useAuth();
  const badges = useTabBadges('DELIVERY_WORKER');

  const tabItems = useMemo<readonly FloatingTabItemConfig[]>(
    () => [
      {
        name: 'dashboard',
        label: 'Home',
        icon: 'home-outline',
        activeIcon: 'home',
      },
      {
        name: 'intercity',
        label: 'Freight',
        icon: 'bus-outline',
        activeIcon: 'bus',
      },
      {
        name: 'deliveries',
        label: 'Trips',
        icon: 'bicycle-outline',
        activeIcon: 'bicycle',
        badgeCount: badges.activeDeliveries,
        isCenter: true,
        accessibilityLabel: 'Active Deliveries',
      },
      {
        name: 'earnings',
        label: 'Earnings',
        icon: 'wallet-outline',
        activeIcon: 'wallet',
      },
      {
        name: 'profile',
        label: 'Profile',
        icon: 'person-outline',
        activeIcon: 'person',
      },
    ],
    [badges.activeDeliveries]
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
      <Tabs.Screen name="dashboard" options={{ title: 'Home' }} />
      <Tabs.Screen name="intercity" options={{ title: 'Freight' }} />
      <Tabs.Screen name="deliveries" options={{ title: 'Trips' }} />
      <Tabs.Screen name="earnings" options={{ title: 'Earnings' }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile' }} />
      <Tabs.Screen name="incidents" options={{ href: null }} />
    </Tabs>
  );
}
