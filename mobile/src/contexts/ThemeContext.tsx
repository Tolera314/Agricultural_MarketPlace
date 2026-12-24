import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useColorScheme } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  buildThemeColors,
  ThemeMode,
  ThemeOverrideContext,
  type ThemePalette,
} from '../constants/theme';

export const THEME_STORAGE_KEY = 'agrimarket_theme_mode';

export interface ThemeStorageAdapter {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
}

let storageAdapter: ThemeStorageAdapter = AsyncStorage;

export function setThemeStorage(adapter: ThemeStorageAdapter): void {
  storageAdapter = adapter;
}

export function normalizeThemeMode(raw?: string | null): ThemeMode {
  if (raw === 'light' || raw === 'dark' || raw === 'system') return raw;
  return 'system';
}

export interface ThemeContextValue {
  mode: ThemeMode;
  resolvedScheme: 'light' | 'dark';
  colors: ThemePalette;
  isDark: boolean;
  setThemeMode: (next: ThemeMode) => Promise<void>;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({
  children,
  initialMode,
}: {
  children: React.ReactNode;
  initialMode?: ThemeMode;
}) {
  const systemScheme = useColorScheme();
  const [mode, setMode] = useState<ThemeMode>(() =>
    initialMode ? normalizeThemeMode(initialMode) : 'system'
  );

  useEffect(() => {
    if (initialMode) return;
    let active = true;
    storageAdapter
      .getItem(THEME_STORAGE_KEY)
      .then((stored) => {
        if (active && stored) {
          setMode(normalizeThemeMode(stored));
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [initialMode]);

  const setThemeMode = useCallback(async (next: ThemeMode) => {
    const normalized = normalizeThemeMode(next);
    setMode(normalized);
    await storageAdapter.setItem(THEME_STORAGE_KEY, normalized).catch(() => {});
  }, []);

  const resolvedScheme: 'light' | 'dark' =
    mode === 'system' ? (systemScheme === 'dark' ? 'dark' : 'light') : mode;

  const colors = useMemo(() => buildThemeColors(resolvedScheme), [resolvedScheme]);

  const value = useMemo<ThemeContextValue>(
    () => ({
      mode,
      resolvedScheme,
      colors,
      isDark: resolvedScheme === 'dark',
      setThemeMode,
    }),
    [mode, resolvedScheme, colors, setThemeMode]
  );

  return (
    <ThemeContext.Provider value={value}>
      <ThemeOverrideContext.Provider value={resolvedScheme}>
        {children}
      </ThemeOverrideContext.Provider>
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used within ThemeProvider');
  }
  return ctx;
}
