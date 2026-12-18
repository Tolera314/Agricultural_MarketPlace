import React from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Redirect } from 'expo-router';
import { useAuth } from '../contexts/AuthContext';
import { Colors } from '../constants/theme';
import { Role } from '../types';

export function homeRouteForRole(role?: Role | null): string {
  switch (role) {
    case 'FARMER':
      return '/(farmer)/dashboard';
    case 'BUYER':
      return '/(buyer)/home';
    case 'DELIVERY_WORKER':
      return '/(driver)/dashboard';
    case 'ADMIN':
    case 'SUPERADMIN':
      return '/admin-blocked';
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
  return <Redirect href={homeRouteForRole(user.role) as any} />;
}
