import React, { useEffect } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from '../contexts/AuthContext';
import { CartProvider } from '../contexts/CartContext';
import { LanguageProvider } from '../contexts/LanguageContext';
import { ThemeProvider, useTheme } from '../contexts/ThemeContext';
import { ToastProvider } from '../contexts/ToastContext';
import { clearPushTokenOnSignOut, syncPushTokenForUser } from '../services/pushNotifications';
import { FloatingAIButton } from '../components/FloatingAIButton';

function PushNotificationRegistrar() {
  const { isAuthenticated, user } = useAuth();
  useEffect(() => {
    if (isAuthenticated && user?.id) {
      void syncPushTokenForUser();
    } else {
      void clearPushTokenOnSignOut();
    }
  }, [isAuthenticated, user?.id]);
  return null;
}

function AppNavigator() {
  const { colors, isDark } = useTheme();
  return (
    <ToastProvider>
      <PushNotificationRegistrar />
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <Stack.Screen name="index" />
        <Stack.Screen name="(auth)" />
        <Stack.Screen name="(onboarding)" />
        <Stack.Screen name="(farmer)" />
        <Stack.Screen name="(buyer)" />
        <Stack.Screen name="(driver)" />
        <Stack.Screen name="admin-blocked" options={{ presentation: 'modal' }} />
        <Stack.Screen name="shared" />
      </Stack>
      <FloatingAIButton />
    </ToastProvider>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <AuthProvider>
          <LanguageProvider>
            <CartProvider>
              <AppNavigator />
            </CartProvider>
          </LanguageProvider>
        </AuthProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
