import React from 'react';
import { Href, Redirect } from 'expo-router';
import { useAuth } from '../contexts/AuthContext';
import { DashboardSkeleton } from '../components/dashboard';
import { Role } from '../types';

/**
 * Authoritative role + onboarding destination resolver (matches web `getDashboardRouteForUser`).
 * Only `PENDING_ROLE` and `IN_PROGRESS` remain in onboarding; once submitted (`PENDING_VERIFICATION`,
 * `REJECTED`, or `COMPLETED`), every user routes straight into their corresponding dashboard.
 */
export function homeRouteForRole(role?: Role | null, onboardingStatus?: string | null): Href {
  if (role === 'ADMIN' || role === 'SUPERADMIN') {
    return '/admin-blocked';
  }
  if (onboardingStatus === 'PENDING_ROLE') {
    return '/(onboarding)/select-role';
  }
  if (onboardingStatus === 'IN_PROGRESS') {
    if (role === 'FARMER') return '/(onboarding)/farmer-kyc';
    if (role === 'DELIVERY_WORKER') return '/(onboarding)/worker-kyc';
    if (role === 'BUYER') return '/(buyer)/home';
    return '/(onboarding)/select-role';
  }

  switch (role) {
    case 'FARMER':
      return '/(farmer)/dashboard';
    case 'BUYER':
      return '/(buyer)/home';
    case 'DELIVERY_WORKER':
      return '/(driver)/dashboard';
    default:
      return '/(auth)/login';
  }
}

export default function Index() {
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return <DashboardSkeleton />;
  }

  if (!user) return <Redirect href="/(buyer)/home" />;
  return <Redirect href={homeRouteForRole(user.role, user.onboardingStatus)} />;
}
