import React, { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useOptionalAuth } from '../contexts/AuthContext';
import { useOptionalLanguage } from '../contexts/LanguageContext';
import { DEFAULT_LANGUAGE, t as translateWithLang } from '../lib/i18n';
import { FontSize, Radius, Spacing, useThemeColors } from '../constants/theme';
import { Avatar } from './ui';

interface MenuEntry {
  id: string;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  danger?: boolean;
  onPress: () => void;
}

export function HeaderProfileAvatar({ size = 36 }: { size?: number }) {
  const theme = useThemeColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const auth = useOptionalAuth();
  const user = auth?.user ?? null;
  const isAuthenticated = Boolean(auth?.isAuthenticated);
  const logout = auth?.logout;
  const langCtx = useOptionalLanguage();
  const t = langCtx?.t ?? ((key: string, fallback?: string) => translateWithLang(DEFAULT_LANGUAGE, key, fallback));
  const [open, setOpen] = useState(false);

  const displayName = user?.fullName || 'Guest';
  const roleLabel =
    user?.role === 'FARMER'
      ? 'Farmer'
      : user?.role === 'DELIVERY_WORKER'
      ? 'Delivery Worker'
      : isAuthenticated
      ? 'Buyer'
      : 'Guest';

  const navigateTo = (path: string) => {
    setOpen(false);
    router.push(path as Parameters<typeof router.push>[0]);
  };

  const entries: MenuEntry[] = isAuthenticated && user
    ? [
        ...(user.role === 'FARMER'
          ? [
              {
                id: 'profile',
                label: 'Farm Profile',
                icon: 'person-outline' as const,
                onPress: () => navigateTo('/(farmer)/profile'),
              },
              {
                id: 'verification',
                label: 'Verification Status',
                icon: 'shield-checkmark-outline' as const,
                onPress: () => navigateTo('/(onboarding)/verification-status'),
              },
              {
                id: 'settings',
                label: t('nav.settings', 'Settings'),
                icon: 'settings-outline' as const,
                onPress: () => navigateTo('/shared/account-settings'),
              },
            ]
          : user.role === 'DELIVERY_WORKER'
          ? [
              {
                id: 'profile',
                label: 'Vehicle & Profile',
                icon: 'person-outline' as const,
                onPress: () => navigateTo('/(driver)/profile'),
              },
              {
                id: 'verification',
                label: 'Verification Status',
                icon: 'shield-checkmark-outline' as const,
                onPress: () => navigateTo('/(onboarding)/verification-status'),
              },
              {
                id: 'settings',
                label: t('nav.settings', 'Account Settings'),
                icon: 'settings-outline' as const,
                onPress: () => navigateTo('/shared/account-settings'),
              },
            ]
          : [
              {
                id: 'profile',
                label: t('nav.profile', 'My Profile'),
                icon: 'person-outline' as const,
                onPress: () => navigateTo('/(buyer)/profile'),
              },
              {
                id: 'orders',
                label: t('nav.orders', 'My Orders'),
                icon: 'receipt-outline' as const,
                onPress: () => navigateTo('/(buyer)/orders'),
              },
              {
                id: 'settings',
                label: t('nav.settings', 'Account Settings'),
                icon: 'settings-outline' as const,
                onPress: () => navigateTo('/shared/account-settings'),
              },
            ]),
        {
          id: 'logout',
          label: 'Sign Out',
          icon: 'log-out-outline',
          danger: true,
          onPress: () => {
            setOpen(false);
            if (logout) {
              void logout().then(() => router.replace('/(auth)/login'));
            } else {
              router.replace('/(auth)/login');
            }
          },
        },
      ]
    : [
        {
          id: 'signin',
          label: 'Sign In',
          icon: 'log-in-outline',
          onPress: () => navigateTo('/(auth)/login'),
        },
        {
          id: 'register',
          label: 'Create Account',
          icon: 'person-add-outline',
          onPress: () => navigateTo('/(auth)/register'),
        },
        {
          id: 'support',
          label: 'Ask AI & Support',
          icon: 'sparkles-outline',
          onPress: () => navigateTo('/shared/support'),
        },
      ];

  return (
    <>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel="Open profile menu"
        onPress={() => setOpen(true)}
        activeOpacity={0.82}
        style={[
          styles.avatarTrigger,
          {
            borderColor: theme.isDark ? theme.border : 'rgba(7, 92, 59, 0.16)',
          },
        ]}
      >
        <Avatar uri={user?.avatarUrl} name={displayName} size={size} />
      </TouchableOpacity>

      <Modal
        visible={open}
        transparent
        animationType="fade"
        onRequestClose={() => setOpen(false)}
        statusBarTranslucent
      >
        <Pressable style={styles.overlay} onPress={() => setOpen(false)}>
          <View
            style={[
              styles.menu,
              {
                marginTop: Math.max(insets.top + 56, 72),
                backgroundColor: theme.surface,
                borderColor: theme.border,
              },
            ]}
          >
            <View style={[styles.menuHeader, { borderBottomColor: theme.border }]}>
              <Text style={[styles.menuName, { color: theme.text }]} numberOfLines={1}>
                {displayName}
              </Text>
              <Text style={[styles.menuRole, { color: theme.primary }]} numberOfLines={1}>
                {roleLabel}
              </Text>
            </View>

            <View style={styles.menuList}>
              {entries.map((entry) => (
                <TouchableOpacity
                  key={entry.id}
                  onPress={entry.onPress}
                  style={styles.menuItem}
                  activeOpacity={0.78}
                >
                  <Ionicons
                    name={entry.icon}
                    size={17}
                    color={entry.danger ? theme.danger : theme.primary}
                  />
                  <Text
                    style={[
                      styles.menuItemLabel,
                      { color: entry.danger ? theme.danger : theme.text },
                      entry.danger && { fontWeight: '700' },
                    ]}
                  >
                    {entry.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  avatarTrigger: {
    borderRadius: 999,
    borderWidth: 1.5,
    padding: 1,
  },
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.22)',
    alignItems: 'flex-end',
    paddingHorizontal: Spacing.lg,
  },
  menu: {
    width: 218,
    borderRadius: Radius.xl,
    borderWidth: 1,
    paddingVertical: 6,
    shadowColor: '#052E16',
    shadowOpacity: 0.16,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  menuHeader: {
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderBottomWidth: 1,
    marginBottom: 4,
  },
  menuName: {
    fontSize: FontSize.sm,
    fontWeight: '700',
  },
  menuRole: {
    fontSize: FontSize.xs,
    fontWeight: '600',
    marginTop: 2,
  },
  menuList: {
    paddingHorizontal: 6,
    paddingBottom: 4,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.sm + 2,
    paddingVertical: 10,
    borderRadius: Radius.md,
  },
  menuItemLabel: {
    fontSize: FontSize.sm,
    fontWeight: '600',
  },
});
