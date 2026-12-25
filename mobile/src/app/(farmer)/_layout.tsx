import React, { useMemo } from 'react';
import { Redirect, Tabs } from 'expo-router';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../contexts/LanguageContext';
import { useTabBadges } from '../../hooks/useTabBadges';
import { DashboardSkeleton } from '../../components/dashboard';
import { FloatingTabBar, type FloatingTabItemConfig } from '../../components/FloatingTabBar';
import { homeRouteForRole } from '../index';

export default function FarmerLayout() {
  const { user, isLoading } = useAuth();
  const { t } = useLanguage();
  const badges = useTabBadges('FARMER');

  const tabItems = useMemo<readonly FloatingTabItemConfig[]>(
    () => [
      {
        name: 'dashboard',
        label: t('nav.home', 'Home'),
        icon: 'home-outline',
        activeIcon: 'home',
      },
      {
        name: 'products',
        label: t('nav.products', 'Products'),
        icon: 'leaf-outline',
        activeIcon: 'leaf',
      },
      {
        name: 'orders',
        label: t('nav.orders', 'Orders'),
        icon: 'bag-handle-outline',
        activeIcon: 'bag-handle',
        badgeCount: badges.activeOrders,
        isCenter: true,
        accessibilityLabel: t('nav.orders', 'Farm Orders'),
      },
      {
        name: 'messages',
        label: t('nav.messages', 'Messages'),
        icon: 'chatbubbles-outline',
        activeIcon: 'chatbubbles',
        badgeCount: badges.unreadMessages,
      },
      {
        name: 'profile',
        label: t('nav.profile', 'Profile'),
        icon: 'person-outline',
        activeIcon: 'person',
      },
    ],
    [badges.activeOrders, badges.unreadMessages, t]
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
      <Tabs.Screen name="dashboard" options={{ title: t('nav.home', 'Home') }} />
      <Tabs.Screen name="products" options={{ title: t('nav.products', 'Products') }} />
      <Tabs.Screen name="orders" options={{ title: t('nav.orders', 'Orders') }} />
      <Tabs.Screen name="messages" options={{ title: t('nav.messages', 'Messages') }} />
      <Tabs.Screen name="profile" options={{ title: t('nav.profile', 'Profile') }} />
      <Tabs.Screen name="product-new" options={{ href: null }} />
      <Tabs.Screen name="product-edit" options={{ href: null }} />
      <Tabs.Screen name="earnings" options={{ href: null }} />
      <Tabs.Screen name="deliveries" options={{ href: null }} />
      <Tabs.Screen name="posts" options={{ href: null }} />
      <Tabs.Screen name="reviews" options={{ href: null }} />
      <Tabs.Screen name="settings" options={{ href: null }} />
      <Tabs.Screen name="notifications" options={{ href: null }} />
    </Tabs>
  );
}
