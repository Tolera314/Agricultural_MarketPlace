import React from 'react';
import { Platform, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter, useSegments } from 'expo-router';
import { useThemeColors } from '../constants/theme';

/**
 * Global floating AI assistant button.
 * Rendered in _layout.tsx so it appears on every screen.
 * Hidden on auth, onboarding, and admin-blocked screens.
 *
 * Uses useSegments() — not usePathname() — because Expo Router
 * preserves route-group parentheses in segments but strips them
 * from pathnames, making regex matching unreliable.
 */

const HIDDEN_SEGMENTS = new Set(['(auth)', '(onboarding)', 'admin-blocked']);

function useShouldHide(): boolean {
  const segments = useSegments();
  // segments[0] is the first path segment, e.g. '(auth)', '(buyer)', 'shared', etc.
  return HIDDEN_SEGMENTS.has(segments[0] as string);
}

export function FloatingAIButton() {
  const theme = useThemeColors();
  const router = useRouter();
  const hidden = useShouldHide();

  if (hidden) return null;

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
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: Platform.OS === 'android' ? 6 : 0,
  },
});
