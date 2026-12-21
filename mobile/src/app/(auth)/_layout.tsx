import React from 'react';
import { Redirect, Stack } from 'expo-router';
import { useAuth } from '../../contexts/AuthContext';
import { DashboardSkeleton } from '../../components/dashboard';
import { Colors } from '../../constants/theme';
import { homeRouteForRole } from '../index';

export default function AuthLayout() {
  const { user, isLoading } = useAuth();

  if (isLoading) return <DashboardSkeleton />;
  if (user) return <Redirect href={homeRouteForRole(user.role, user.onboardingStatus)} />;

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: Colors.background },
      }}
    />
  );
}
