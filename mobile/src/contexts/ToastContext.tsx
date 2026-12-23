import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FontSize, Radius, Spacing, useThemeColors } from '../constants/theme';
import { setMaintenanceModeHandler } from '../services/api';
import { useReducedMotion } from '../utils/motion';

export type ToastTone = 'success' | 'info' | 'warning' | 'error';

export interface ToastPayload {
  message: string;
  tone?: ToastTone;
  durationMs?: number;
}

interface ActiveToast extends Required<ToastPayload> {
  id: number;
}

interface ToastContextValue {
  showToast: (message: string, tone?: ToastTone, durationMs?: number) => void;
  dismissToast: () => void;
  isOffline: boolean;
  maintenanceMessage: string | null;
  dismissMaintenance: () => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const theme = useThemeColors();
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();

  const [toast, setToast] = useState<ActiveToast | null>(null);
  const [isOffline, setIsOffline] = useState(false);
  const [maintenanceMessage, setMaintenanceMessage] = useState<string | null>(null);

  const [slideY] = useState(() => new Animated.Value(-24));
  const [opacity] = useState(() => new Animated.Value(0));
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const idRef = useRef(1);

  const dismissToast = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setToast(null);
  }, []);

  const showToast = useCallback(
    (message: string, tone: ToastTone = 'info', durationMs = 3400) => {
      if (!message.trim()) return;
      if (timerRef.current) clearTimeout(timerRef.current);

      const id = idRef.current++;
      setToast({ id, message: message.trim(), tone, durationMs });

      if (!reducedMotion && typeof Animated?.parallel === 'function') {
        slideY.setValue(-18);
        opacity.setValue(0);
        Animated.parallel([
          Animated.timing(slideY, { toValue: 0, duration: 220, useNativeDriver: true }),
          Animated.timing(opacity, { toValue: 1, duration: 220, useNativeDriver: true }),
        ]).start();
      } else {
        slideY.setValue(0);
        opacity.setValue(1);
      }

      timerRef.current = setTimeout(() => {
        setToast((cur) => (cur?.id === id ? null : cur));
      }, durationMs);
    },
    [opacity, reducedMotion, slideY]
  );

  useEffect(() => {
    setMaintenanceModeHandler((msg) => {
      setMaintenanceMessage(msg || 'AgriMarket is undergoing brief scheduled maintenance.');
    });

    let unsubNet: (() => void) | undefined;
    if (typeof NetInfo?.addEventListener === 'function') {
      unsubNet = NetInfo.addEventListener((state) => {
        const offline = state.isConnected === false || state.isInternetReachable === false;
        setIsOffline(offline);
      });
    }

    return () => {
      setMaintenanceModeHandler(null);
      unsubNet?.();
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const dismissMaintenance = useCallback(() => setMaintenanceMessage(null), []);

  const value = useMemo<ToastContextValue>(
    () => ({
      showToast,
      dismissToast,
      isOffline,
      maintenanceMessage,
      dismissMaintenance,
    }),
    [showToast, dismissToast, isOffline, maintenanceMessage, dismissMaintenance]
  );

  const tonePalette = (tone: ToastTone) => {
    switch (tone) {
      case 'success':
        return { bg: '#065F46', icon: 'checkmark-circle' as const };
      case 'warning':
        return { bg: '#92400E', icon: 'warning' as const };
      case 'error':
        return { bg: '#991B1B', icon: 'alert-circle' as const };
      default:
        return { bg: theme.isDark ? '#14532D' : '#1E3A8A', icon: 'information-circle' as const };
    }
  };

  return (
    <ToastContext.Provider value={value}>
      <View style={{ flex: 1 }}>
        {children}

        {(isOffline || maintenanceMessage || toast) && (
          <View
            pointerEvents="box-none"
            style={[styles.host, { top: Math.max(insets.top + 6, 16) }]}
          >
            {isOffline ? (
              <View style={[styles.statusBanner, { backgroundColor: '#92400E' }]}>
                <Ionicons name="cloud-offline-outline" size={15} color="#FEF3C7" />
                <Text style={styles.bannerText}>
                  Offline mode — changes requiring network will sync when reconnected
                </Text>
              </View>
            ) : null}

            {maintenanceMessage ? (
              <TouchableOpacity
                activeOpacity={0.9}
                onPress={dismissMaintenance}
                style={[styles.statusBanner, { backgroundColor: '#7C2D12' }]}
              >
                <Ionicons name="construct-outline" size={15} color="#FFEDD5" />
                <Text style={styles.bannerText} numberOfLines={2}>
                  {maintenanceMessage}
                </Text>
                <Ionicons name="close" size={14} color="#FFEDD5" />
              </TouchableOpacity>
            ) : null}

            {toast ? (
              <Animated.View
                style={[
                  styles.toastCard,
                  {
                    backgroundColor: tonePalette(toast.tone).bg,
                    opacity,
                    transform: [{ translateY: slideY }],
                  },
                ]}
              >
                <Ionicons name={tonePalette(toast.tone).icon} size={18} color="#FFFFFF" />
                <Text style={styles.toastText} numberOfLines={3}>
                  {toast.message}
                </Text>
                <TouchableOpacity onPress={dismissToast} hitSlop={8}>
                  <Ionicons name="close" size={16} color="#FFFFFF" />
                </TouchableOpacity>
              </Animated.View>
            ) : null}
          </View>
        )}
      </View>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    return {
      showToast: () => {},
      dismissToast: () => {},
      isOffline: false,
      maintenanceMessage: null,
      dismissMaintenance: () => {},
    };
  }
  return ctx;
}

const styles = StyleSheet.create({
  host: {
    position: 'absolute',
    left: Spacing.lg,
    right: Spacing.lg,
    gap: Spacing.xs,
    zIndex: 999,
  },
  statusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical: 8,
    borderRadius: Radius.lg,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  bannerText: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: FontSize.xs,
    fontWeight: '700',
  },
  toastCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical: 12,
    borderRadius: Radius.xl,
    shadowColor: '#000',
    shadowOpacity: 0.22,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  toastText: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: FontSize.sm,
    fontWeight: '700',
    lineHeight: 18,
  },
});
