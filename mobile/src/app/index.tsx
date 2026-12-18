import React from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Href, Redirect } from 'expo-router';
import { useAuth } from '../contexts/AuthContext';
import { Colors } from '../constants/theme';
import { Role } from '../types';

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
    return '/(onboarding)/select-role';
  }
  if (onboardingStatus === 'PENDING_VERIFICATION' || onboardingStatus === 'REJECTED') {
    return '/(onboarding)/verification-status';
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
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.background }}>
        <ActivityIndicator size="large" color={Colors.primary} />
      </View>
    );
  }

  if (!user) return <Redirect href="/(auth)/login" />;
  return <Redirect href={homeRouteForRole(user.role, user.onboardingStatus)} />;
}
