import React, { useMemo } from 'react';
import { Redirect, Tabs } from 'expo-router';
import { useAuth } from '../../contexts/AuthContext';
import { useTabBadges } from '../../hooks/useTabBadges';
import { DashboardSkeleton } from '../../components/dashboard';
import { FloatingTabBar, type FloatingTabItemConfig } from '../../components/FloatingTabBar';
import { homeRouteForRole } from '../index';

export default function FarmerLayout() {
  const { user, isLoading } = useAuth();
  const badges = useTabBadges('FARMER');

  const tabItems = useMemo<readonly FloatingTabItemConfig[]>(
    () => [
      {
        name: 'dashboard',
        label: 'Home',
        icon: 'home-outline',
        activeIcon: 'home',
      },
      {
        name: 'products',
        label: 'Products',
        icon: 'leaf-outline',
        activeIcon: 'leaf',
      },
      {
        name: 'orders',
        label: 'Orders',
        icon: 'bag-handle-outline',
        activeIcon: 'bag-handle',
        badgeCount: badges.activeOrders,
        isCenter: true,
        accessibilityLabel: 'Farm Orders',
      },
      {
        name: 'messages',
        label: 'Messages',
        icon: 'chatbubbles-outline',
        activeIcon: 'chatbubbles',
        badgeCount: badges.unreadMessages,
      },
      {
        name: 'profile',
        label: 'Profile',
        icon: 'person-outline',
        activeIcon: 'person',
      },
    ],
    [badges.activeOrders, badges.unreadMessages]
  );

  if (isLoading) return <DashboardSkeleton />;
  if (!user) return <Redirect href="/(auth)/login" />;
  if (
    user.onboardingStatus === 'PENDING_ROLE' ||
    user.onboardingStatus === 'IN_PROGRESS' ||
    user.role !== 'FARMER'
  ) {
    return <Redirect href={homeRouteForRole(user.role, user.onboardingStatus)} />;
  }

  return (
    <Tabs
      screenOptions={{ headerShown: false }}
      tabBar={(props) => <FloatingTabBar {...props} items={tabItems} />}
    >
      <Tabs.Screen name="dashboard" options={{ title: 'Home' }} />
      <Tabs.Screen name="products" options={{ title: 'Products' }} />
      <Tabs.Screen name="orders" options={{ title: 'Orders' }} />
      <Tabs.Screen name="messages" options={{ title: 'Messages' }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile' }} />
      <Tabs.Screen name="product-new" options={{ href: null }} />
      <Tabs.Screen name="product-edit" options={{ href: null }} />
      <Tabs.Screen name="earnings" options={{ href: null }} />
      <Tabs.Screen name="deliveries" options={{ href: null }} />
      <Tabs.Screen name="posts" options={{ href: null }} />
      <Tabs.Screen name="reviews" options={{ href: null }} />
      <Tabs.Screen name="settings" options={{ href: null }} />
    </Tabs>
  );
}
