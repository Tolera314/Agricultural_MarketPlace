/**
 * AiButtons — shared icon buttons used by FloatingAIButton and SupportAssistant.
 *
 * Both icons are drawn with react-native-svg so there is no lucide-react-native
 * dependency.  The Bot icon reproduces the Lucide robot-head path; the
 * MenuButton uses a three-line hamburger where the middle line is shorter.
 */
import React from 'react';
import { Pressable, StyleSheet, ViewStyle } from 'react-native';
import Svg, { Path, Rect, Circle } from 'react-native-svg';

// ─── Bot SVG (Lucide-compatible robot head) ───────────────────────────────────

function BotIcon({ size = 24, color = '#FFFFFF', strokeWidth = 2 }: { size?: number; color?: string; strokeWidth?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      {/* Head rectangle */}
      <Rect x={3} y={6} width={18} height={13} rx={2} stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
      {/* Antenna */}
      <Path d="M12 6V3" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" />
      {/* Antenna dot */}
      <Circle cx={12} cy={3} r={1} fill={color} />
      {/* Left eye */}
      <Circle cx={9} cy={12} r={1.2} fill={color} />
      {/* Right eye */}
      <Circle cx={15} cy={12} r={1.2} fill={color} />
      {/* Mouth */}
      <Path d="M9 15.5h6" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" />
    </Svg>
  );
}

// ─── Menu SVG (3 lines, shorter middle) ──────────────────────────────────────

function MenuIcon({ size = 24, color = '#0B6B38', strokeWidth = 2 }: { size?: number; color?: string; strokeWidth?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      {/* Top line  — full width */}
      <Path d="M3 6 L21 6"  stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" />
      {/* Middle line — noticeably shorter */}
      <Path d="M3 12 L14 12" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" />
      {/* Bottom line — full width */}
      <Path d="M3 18 L21 18" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" />
    </Svg>
  );
}

// ─── MenuButton ───────────────────────────────────────────────────────────────

export function MenuButton({
  onPress,
  size = 48,
  style,
}: {
  onPress?: () => void;
  size?: number;
  style?: ViewStyle;
}) {
  const svgSize = Math.round(size * 0.5);
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        styles.menu,
        { width: size, height: size, borderRadius: Math.round(size * 0.33) },
        pressed && { opacity: 0.7 },
        style,
      ]}
      accessibilityRole="button"
      accessibilityLabel="Open menu"
    >
      <MenuIcon size={svgSize} />
    </Pressable>
  );
}

// ─── AssistantButton ──────────────────────────────────────────────────────────

export function AssistantButton({
  onPress,
  size = 48,
  style,
}: {
  onPress?: () => void;
  size?: number;
  style?: ViewStyle;
}) {
  const svgSize = Math.round(size * 0.5);
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        styles.bot,
        { width: size, height: size, borderRadius: Math.round(size * 0.33) },
        pressed && { opacity: 0.85, transform: [{ scale: 0.96 }] },
        style,
      ]}
      accessibilityRole="button"
      accessibilityLabel="Open AI assistant"
    >
      <BotIcon size={svgSize} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  menu: {
    backgroundColor: '#FFFFFF',
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  bot: {
    backgroundColor: '#075C3B',
  },
});
