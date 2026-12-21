import React from 'react';
import { Redirect, Stack } from 'expo-router';
import { useAuth } from '../../contexts/AuthContext';
import { DashboardSkeleton } from '../../components/dashboard';
import { Colors } from '../../constants/theme';

export default function OnboardingLayout() {
  const { user, isLoading } = useAuth();

  if (isLoading) return <DashboardSkeleton />;
  if (!user) return <Redirect href="/(auth)/login" />;

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: Colors.background },
      }}
    />
  );
}
