import React from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider } from '../contexts/AuthContext';
import { CartProvider } from '../contexts/CartContext';
import { LanguageProvider } from '../contexts/LanguageContext';
import { Colors } from '../constants/theme';

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <LanguageProvider>
          <CartProvider>
            <StatusBar style="dark" />
            <Stack
              screenOptions={{
                headerShown: false,
                contentStyle: { backgroundColor: Colors.background },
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
          </CartProvider>
        </LanguageProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}
