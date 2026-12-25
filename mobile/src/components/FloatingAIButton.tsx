import React from 'react';
import { StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { usePathname, useRouter } from 'expo-router';
import { useThemeColors } from '../constants/theme';

const HIDDEN_PATTERNS = [
  /^\/(auth)\//,
  /^\/(onboarding)\//,
  /^\/admin-blocked/,
];

function shouldHide(pathname: string): boolean {
  return HIDDEN_PATTERNS.some((re) => re.test(pathname));
}

export function FloatingAIButton() {
  const theme = useThemeColors();
  const router = useRouter();
  const pathname = usePathname();

  if (shouldHide(pathname)) return null;

  return (
    <TouchableOpacity
      style={[styles.fab, { backgroundColor: theme.primary }]}
      onPress={() => router.push('/shared/support')}
      activeOpacity={0.85}
      accessibilityLabel="Open AI assistant"
      accessibilityRole="button"
    >
      <Ionicons name="sparkles-outline" size={22} color="#FFFFFF" />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  fab: {
    position: 'absolute',
    bottom: 90,
    right: 16,
    zIndex: 999,
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    // iOS shadow
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    // Android
    elevation: 6,
  },
});
