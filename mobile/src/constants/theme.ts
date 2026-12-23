/**
 * AgriMarket design tokens — aligned with the Next.js website
 * (`frontend/src/app/globals.css` palette).
 */
import React, { useContext } from 'react';
import { useColorScheme, type ColorSchemeName } from 'react-native';

export type ThemeMode = 'system' | 'light' | 'dark';

export const Colors = {
  // Brand
  primary: '#075C3B',
  primaryDark: '#05462D',
  primaryDarkTheme: '#10B981',
  primaryLight: '#EBF7F0',
  emerald: '#059669',
  emeraldLight: '#34D399',
  gold: '#D9A441',
  terracotta: '#C76D4A',

  // Semantic theme palette (matches website light/dark)
  background: '#FAF8F5',
  surface: '#FFFFFF',
  surfaceAlt: '#F2F7F4',
  border: '#E5EDE7',
  borderStrong: '#D7E6DD',

  text: '#1E2923',
  textSecondary: '#517663',
  textMuted: '#7A9988',
  textInverse: '#FFFFFF',

  success: '#059669',
  successBg: '#EBF7F0',
  warning: '#D97706',
  warningBg: '#FEF3C7',
  danger: '#DC2626',
  dangerBg: '#FEE2E2',
  info: '#2563EB',
  infoBg: '#DBEAFE',

  // Dark mode
  darkBackground: '#07130D',
  darkSurface: '#0D221A',
  darkSurfaceAlt: '#11241B',
  darkBorder: '#132A20',
  darkBorderStrong: '#1E4130',
  darkText: '#E6F4ED',
  darkTextSecondary: '#88B8A0',
  darkTextMuted: '#64947C',
} as const;

export const Spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
} as const;

export const Radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  full: 999,
} as const;

export const FontSize = {
  xs: 11,
  sm: 13,
  md: 15,
  lg: 17,
  xl: 20,
  xxl: 24,
  xxxl: 30,
} as const;

/** Dashboard page background used across role dashboards. */
export const DashboardColors = {
  pageBg: '#F4F8F4',
  card: '#FFFFFF',
  primary: Colors.primary,
  primaryDark: Colors.primaryDark,
  text: Colors.text,
  muted: Colors.textSecondary,
  border: Colors.border,
} as const;

/**
 * Primary CTA color aligned with platform design spec:
 * Light mode: #075C3B | Dark mode: #10B981
 */
export function getPrimaryButtonColor(scheme?: ColorSchemeName | null): string {
  return scheme === 'dark' ? Colors.primaryDarkTheme : Colors.primary;
}

export interface ThemePalette {
  isDark: boolean;
  primary: string;
  primaryTint: string;
  primaryOnDarkText: string;
  background: string;
  surface: string;
  surfaceAlt: string;
  border: string;
  borderStrong: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  success: string;
  successBg: string;
  warning: string;
  warningBg: string;
  danger: string;
  dangerBg: string;
  info: string;
  infoBg: string;
}

export function buildThemeColors(scheme?: ColorSchemeName | null): ThemePalette {
  const isDark = scheme === 'dark';
  return {
    isDark,
    primary: getPrimaryButtonColor(scheme),
    primaryTint: isDark ? 'rgba(16, 185, 129, 0.16)' : Colors.primaryLight,
    primaryOnDarkText: isDark ? '#032216' : '#FFFFFF',
    background: isDark ? Colors.darkBackground : Colors.background,
    surface: isDark ? Colors.darkSurface : Colors.surface,
    surfaceAlt: isDark ? Colors.darkSurfaceAlt : Colors.surfaceAlt,
    border: isDark ? Colors.darkBorder : Colors.border,
    borderStrong: isDark ? Colors.darkBorderStrong : Colors.borderStrong,
    text: isDark ? Colors.darkText : Colors.text,
    textSecondary: isDark ? Colors.darkTextSecondary : Colors.textSecondary,
    textMuted: isDark ? Colors.darkTextMuted : Colors.textMuted,
    success: isDark ? '#34D399' : Colors.success,
    successBg: isDark ? 'rgba(16, 185, 129, 0.16)' : Colors.successBg,
    warning: isDark ? '#FBBF24' : Colors.warning,
    warningBg: isDark ? 'rgba(245, 158, 11, 0.16)' : Colors.warningBg,
    danger: isDark ? '#F87171' : Colors.danger,
    dangerBg: isDark ? 'rgba(239, 68, 68, 0.16)' : Colors.dangerBg,
    info: isDark ? '#60A5FA' : Colors.info,
    infoBg: isDark ? 'rgba(59, 130, 246, 0.16)' : Colors.infoBg,
  };
}

/**
 * Lightweight override context populated by ThemeProvider so `useThemeColors()`
 * honors explicit user theme choices while remaining safe outside ThemeProvider.
 */
export const ThemeOverrideContext = React.createContext<'light' | 'dark' | null>(null);

export function useThemeColors(): ThemePalette {
  const override = useContext(ThemeOverrideContext);
  const systemScheme = useColorScheme();
  const effectiveScheme = override ?? systemScheme;
  return buildThemeColors(effectiveScheme);
}
