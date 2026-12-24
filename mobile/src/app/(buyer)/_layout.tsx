import React, { useMemo } from 'react';
import { Redirect, Tabs } from 'expo-router';
import { useAuth } from '../../contexts/AuthContext';
import { useCart } from '../../contexts/CartContext';
import { useTabBadges } from '../../hooks/useTabBadges';
import { DashboardSkeleton } from '../../components/dashboard';
import { FloatingTabBar, type FloatingTabItemConfig } from '../../components/FloatingTabBar';
import { homeRouteForRole } from '../index';

export default function BuyerLayout() {
  const { user, isLoading } = useAuth();
  const { count: cartCount } = useCart();
  const badges = useTabBadges('BUYER');

  const tabItems = useMemo<readonly FloatingTabItemConfig[]>(
    () => [
      {
        name: 'home',
        label: 'Home',
        icon: 'home-outline',
        activeIcon: 'home',
      },
      {
        name: 'browse',
        label: 'Market',
        icon: 'storefront-outline',
        activeIcon: 'storefront',
      },
      {
        name: 'cart',
        label: 'Cart',
        icon: 'cart-outline',
        activeIcon: 'cart',
        badgeCount: cartCount,
        isCenter: true,
        accessibilityLabel: 'Shopping Cart',
      },
      {
        name: 'orders',
        label: 'Orders',
        icon: 'receipt-outline',
        activeIcon: 'receipt',
        badgeCount: badges.activeOrders,
      },
      {
        name: 'profile',
        label: 'Profile',
        icon: 'person-outline',
        activeIcon: 'person',
      },
    ],
    [badges.activeOrders, cartCount]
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
      <Tabs.Screen name="home" options={{ title: 'Home' }} />
      <Tabs.Screen name="browse" options={{ title: 'Market' }} />
      <Tabs.Screen name="cart" options={{ title: 'Cart' }} />
      <Tabs.Screen name="orders" options={{ title: 'Orders' }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile' }} />
      <Tabs.Screen name="favorites" options={{ href: null }} />
      <Tabs.Screen name="checkout" options={{ href: null }} />
    </Tabs>
  );
}
