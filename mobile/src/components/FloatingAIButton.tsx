import React from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path, Rect, Circle } from 'react-native-svg';
import { useRouter, useSegments } from 'expo-router';

/**
 * Global floating "Ask AI" pill button.
 * Uses an inline SVG robot-head icon (no lucide-react-native dependency).
 * Hidden on auth, onboarding, and admin-blocked screens.
 */

const HIDDEN_SEGMENTS = new Set(['(auth)', '(onboarding)', 'admin-blocked']);

function useShouldHide(): boolean {
  const segments = useSegments();
  return HIDDEN_SEGMENTS.has(segments[0] as string);
}

function BotIcon() {
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
      <Rect x={3} y={6} width={18} height={13} rx={2} stroke="#FFFFFF" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      <Path d="M12 6V3" stroke="#FFFFFF" strokeWidth={2} strokeLinecap="round" />
      <Circle cx={12} cy={3} r={1} fill="#FFFFFF" />
      <Circle cx={9} cy={12} r={1.2} fill="#FFFFFF" />
      <Circle cx={15} cy={12} r={1.2} fill="#FFFFFF" />
      <Path d="M9 15.5h6" stroke="#FFFFFF" strokeWidth={2} strokeLinecap="round" />
    </Svg>
  );
}

export function FloatingAIButton() {
  const router = useRouter();
  const hidden = useShouldHide();

  if (hidden) return null;

  return (
    <Pressable
      onPress={() => router.push('/shared/support')}
      accessibilityLabel="Open AI assistant"
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.pill,
        pressed && styles.pillPressed,
      ]}
    >
      <View style={styles.iconWrap}>
        <BotIcon />
      </View>
      <Text style={styles.label}>Ask AI</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    position: 'absolute',
    bottom: 150,
    right: 16,
    zIndex: 999,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: '#075C3B',
    paddingLeft: 10,
    paddingRight: 16,
    paddingVertical: 11,
    borderRadius: 32,
    borderWidth: 1,
    borderColor: 'rgba(52,211,153,0.3)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.22,
    shadowRadius: 8,
    elevation: Platform.OS === 'android' ? 6 : 0,
  },
  pillPressed: {
    opacity: 0.88,
    transform: [{ scale: 0.96 }],
  },
  iconWrap: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
});
