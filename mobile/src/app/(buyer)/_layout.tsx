import React, { useMemo } from 'react';
import { Redirect, Tabs } from 'expo-router';
import { useAuth } from '../../contexts/AuthContext';
import { useCart } from '../../contexts/CartContext';
import { useLanguage } from '../../contexts/LanguageContext';
import { useTabBadges } from '../../hooks/useTabBadges';
import { DashboardSkeleton } from '../../components/dashboard';
import { FloatingTabBar, type FloatingTabItemConfig } from '../../components/FloatingTabBar';
import { homeRouteForRole } from '../index';

export default function BuyerLayout() {
  const { user, isLoading } = useAuth();
  const { count: cartCount } = useCart();
  const { t } = useLanguage();
  const badges = useTabBadges('BUYER');

  const tabItems = useMemo<readonly FloatingTabItemConfig[]>(
    () => [
      {
        name: 'home',
        label: t('nav.home', 'Home'),
        icon: 'home-outline',
        activeIcon: 'home',
      },
      {
        name: 'browse',
        label: t('nav.market', 'Marketplace'),
        icon: 'storefront-outline',
        activeIcon: 'storefront',
      },
      {
        name: 'cart',
        label: t('nav.cart', 'Cart'),
        icon: 'cart-outline',
        activeIcon: 'cart',
        badgeCount: cartCount,
        isCenter: true,
        accessibilityLabel: t('nav.cart', 'Shopping Cart'),
      },
      {
        name: 'orders',
        label: t('nav.orders', 'Orders'),
        icon: 'receipt-outline',
        activeIcon: 'receipt',
        badgeCount: badges.activeOrders,
      },
      {
        name: 'profile',
        label: t('nav.profile', 'Profile'),
        icon: 'person-outline',
        activeIcon: 'person',
      },
    ],
    [badges.activeOrders, cartCount, t]
  );

  if (isLoading) return <DashboardSkeleton />;
  // Allow unauthenticated guests to browse Home, Market, Products, Farmers, and Cart.
  if (
    user &&
    (user.onboardingStatus === 'PENDING_ROLE' ||
      user.onboardingStatus === 'IN_PROGRESS' ||
      user.role !== 'BUYER')
  ) {
    return <Redirect href={homeRouteForRole(user.role, user.onboardingStatus)} />;
  }

  return (
    <Tabs
      screenOptions={{ headerShown: false }}
      tabBar={(props) => <FloatingTabBar {...props} items={tabItems} />}
    >
      <Tabs.Screen name="home" options={{ title: t('nav.home', 'Home') }} />
      <Tabs.Screen name="browse" options={{ title: t('nav.market', 'Market') }} />
      <Tabs.Screen name="cart" options={{ title: t('nav.cart', 'Cart') }} />
      <Tabs.Screen name="orders" options={{ title: t('nav.orders', 'Orders') }} />
      <Tabs.Screen name="profile" options={{ title: t('nav.profile', 'Profile') }} />
      <Tabs.Screen name="favorites" options={{ href: null }} />
      <Tabs.Screen name="checkout" options={{ href: null }} />
    </Tabs>
  );
}
