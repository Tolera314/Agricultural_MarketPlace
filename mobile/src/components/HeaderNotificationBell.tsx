import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../contexts/AuthContext';
import { notificationApi } from '../services/notificationApi';
import {
  formatMobileRelativeTime,
  getMobileNotificationsPageRoute,
  resolveMobileNotificationRoute,
} from '../utils/notificationLinks';
import { FontSize, Radius, Spacing, useThemeColors } from '../constants/theme';
import { Notification } from '../types';

export interface HeaderNotificationBellProps {
  compact?: boolean;
  initialUnreadCount?: number;
  onSeeMorePress?: () => void;
}

function getBellItemIcon(type?: string): keyof typeof Ionicons.glyphMap {
  const upper = String(type || '').toUpperCase();
  if (upper.includes('MESSAGE') || upper.includes('CHAT')) return 'chatbubble-ellipses-outline';
  if (upper.includes('WITHDRAWAL') || upper.includes('PAYOUT') || upper.includes('COD')) {
    return 'cash-outline';
  }
  if (upper.includes('DELIVERY') || upper.includes('SHIPMENT') || upper.includes('OFFER')) {
    return 'bicycle-outline';
  }
  if (upper.includes('VERIFICATION') || upper.includes('KYC') || upper.includes('SECURITY')) {
    return 'shield-checkmark-outline';
  }
  if (upper.includes('ORDER')) return 'bag-check-outline';
  return 'notifications-outline';
}

export function HeaderNotificationBell({
  compact = false,
  initialUnreadCount = 0,
  onSeeMorePress,
}: HeaderNotificationBellProps) {
  const { user, isAuthenticated } = useAuth();
  const router = useRouter();
  const theme = useThemeColors();
  const insets = useSafeAreaInsets();

  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);
  const [items, setItems] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = useState(initialUnreadCount);

  useEffect(() => {
    setUnreadCount((prev) => (items.length === 0 ? initialUnreadCount : prev));
  }, [initialUnreadCount, items.length]);

  const loadRecent = useCallback(async () => {
    if (!isAuthenticated) return;
    setLoading(true);
    try {
      const res = await notificationApi.list({ page: 1, limit: 7 });
      setItems(res.items);
      setUnreadCount(res.unreadCount);
    } catch {
      // ignore non-blocking refresh error
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    void loadRecent();
  }, [loadRecent]);

  const handleOpen = () => {
    if (!isAuthenticated) {
      router.push('/(auth)/login');
      return;
    }
    setOpen(true);
    void loadRecent();
  };

  const handleItemPress = async (notif: Notification) => {
    const alreadyRead = Boolean(notif.isRead || notif.readAt || notif.status === 'READ');
    if (!alreadyRead) {
      setItems((prev) =>
        prev.map((item) =>
          item.id === notif.id
            ? { ...item, isRead: true, readAt: item.readAt || new Date().toISOString() }
            : item
        )
      );
      setUnreadCount((prev) => Math.max(0, prev - 1));
      notificationApi
        .markRead(notif.id)
        .then((res) => {
          if (typeof res?.unreadCount === 'number') setUnreadCount(res.unreadCount);
        })
        .catch(() => {});
    }

    setOpen(false);
    const target = resolveMobileNotificationRoute(notif, user?.role);
    router.push(target as any);
  };

  const handleMarkAllRead = async () => {
    if (markingAll || unreadCount === 0) return;
    setMarkingAll(true);
    try {
      await notificationApi.markAllRead();
      setItems((prev) =>
        prev.map((item) => ({
          ...item,
          isRead: true,
          readAt: item.readAt || new Date().toISOString(),
        }))
      );
      setUnreadCount(0);
    } catch {
      // ignore non-blocking failure
    } finally {
      setMarkingAll(false);
    }
  };

  const handleSeeMore = () => {
    setOpen(false);
    if (onSeeMorePress) {
      onSeeMorePress();
      return;
    }
    router.push(getMobileNotificationsPageRoute(user?.role) as any);
  };

  const surfaceBorder = theme.isDark ? theme.border : 'rgba(7, 92, 59, 0.08)';

  return (
    <>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel="Notifications"
        onPress={handleOpen}
        activeOpacity={0.82}
        style={[
          compact ? styles.compactBtn : styles.circleBtn,
          {
            backgroundColor: compact ? theme.surfaceAlt : theme.surface,
            borderColor: surfaceBorder,
          },
        ]}
      >
        <Ionicons
          name="notifications-outline"
          size={compact ? 19 : 20}
          color={theme.primary}
        />
        {unreadCount > 0 ? (
          <View style={[styles.badge, { backgroundColor: theme.danger }]}>
            <Text style={styles.badgeText}>{unreadCount > 9 ? '9+' : unreadCount}</Text>
          </View>
        ) : null}
      </TouchableOpacity>

      <Modal
        visible={open}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setOpen(false)}
      >
        <View style={styles.backdropWrap}>
          <Pressable style={styles.backdrop} onPress={() => setOpen(false)} />
          <View
            style={[
              styles.dropdownCard,
              {
                marginTop: Math.max(insets.top + 56, 72),
                backgroundColor: theme.surface,
                borderColor: theme.border,
              },
            ]}
          >
            {/* Header */}
            <View
              style={[
                styles.dropdownHeader,
                { borderBottomColor: theme.border, backgroundColor: theme.surfaceAlt },
              ]}
            >
              <View style={styles.headerLeft}>
                <Ionicons name="notifications" size={16} color={theme.primary} />
                <Text style={[styles.headerTitle, { color: theme.text }]}>Notifications</Text>
                {unreadCount > 0 ? (
                  <View style={[styles.unreadPill, { backgroundColor: theme.primaryTint }]}>
                    <Text style={[styles.unreadPillText, { color: theme.primary }]}>
                      {unreadCount} unread
                    </Text>
                  </View>
                ) : null}
              </View>

              <View style={styles.headerActions}>
                {unreadCount > 0 ? (
                  <TouchableOpacity
                    onPress={() => void handleMarkAllRead()}
                    disabled={markingAll}
                    style={styles.markAllBtn}
                  >
                    <Text style={[styles.markAllText, { color: theme.primary }]}>
                      {markingAll ? 'Marking...' : 'Mark all read'}
                    </Text>
                  </TouchableOpacity>
                ) : null}
                <TouchableOpacity onPress={() => setOpen(false)} hitSlop={8}>
                  <Ionicons name="close" size={18} color={theme.textMuted} />
                </TouchableOpacity>
              </View>
            </View>

            {/* Body */}
            <ScrollView style={styles.scrollArea} showsVerticalScrollIndicator={false}>
              {loading && items.length === 0 ? (
                <View style={styles.centerBox}>
                  <ActivityIndicator size="small" color={theme.primary} />
                  <Text style={[styles.emptySubtitle, { color: theme.textMuted }]}>
                    Loading alerts...
                  </Text>
                </View>
              ) : items.length === 0 ? (
                <View style={styles.centerBox}>
                  <Ionicons name="notifications-off-outline" size={28} color={theme.textMuted} />
                  <Text style={[styles.emptyTitle, { color: theme.text }]}>
                    All caught up
                  </Text>
                  <Text style={[styles.emptySubtitle, { color: theme.textMuted }]}>
                    Order alerts, messages, and dispatch notices will appear here.
                  </Text>
                </View>
              ) : (
                items.slice(0, 6).map((item, idx) => {
                  const isRead = Boolean(item.isRead || item.readAt || item.status === 'READ');
                  const rel = formatMobileRelativeTime(item.createdAt);
                  return (
                    <TouchableOpacity
                      key={item.id}
                      activeOpacity={0.78}
                      onPress={() => void handleItemPress(item)}
                      style={[
                        styles.itemRow,
                        idx < Math.min(items.length, 6) - 1 && {
                          borderBottomWidth: 1,
                          borderBottomColor: theme.border,
                        },
                        !isRead && { backgroundColor: theme.primaryTint },
                      ]}
                    >
                      <View
                        style={[
                          styles.itemIconWrap,
                          { backgroundColor: isRead ? theme.surfaceAlt : theme.surface },
                        ]}
                      >
                        <Ionicons
                          name={getBellItemIcon(item.type)}
                          size={16}
                          color={theme.primary}
                        />
                      </View>
                      <View style={styles.itemContent}>
                        <View style={styles.itemTitleRow}>
                          <Text
                            style={[styles.itemTitle, { color: theme.text }]}
                            numberOfLines={1}
                          >
                            {item.title || 'Notification'}
                          </Text>
                          {rel ? (
                            <Text style={[styles.itemTime, { color: theme.textMuted }]}>
                              {rel}
                            </Text>
                          ) : null}
                        </View>
                        <Text
                          style={[styles.itemMessage, { color: theme.textSecondary }]}
                          numberOfLines={2}
                        >
                          {item.message || item.body || ''}
                        </Text>
                      </View>
                      {!isRead ? (
                        <View style={[styles.unreadDot, { backgroundColor: theme.danger }]} />
                      ) : (
                        <Ionicons name="chevron-forward" size={14} color={theme.textMuted} />
                      )}
                    </TouchableOpacity>
                  );
                })
              )}
            </ScrollView>

            {/* Footer: See More */}
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={handleSeeMore}
              style={[
                styles.footerBtn,
                { borderTopColor: theme.border, backgroundColor: theme.surfaceAlt },
              ]}
            >
              <Text style={[styles.footerBtnText, { color: theme.primary }]}>
                See more notifications
              </Text>
              <Ionicons name="arrow-forward" size={15} color={theme.primary} />
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  circleBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#042617',
    shadowOpacity: 0.05,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  compactBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    top: -2,
    right: -2,
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '800',
  },
  backdropWrap: {
    flex: 1,
    alignItems: 'flex-end',
    paddingHorizontal: Spacing.md,
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
  },
  dropdownCard: {
    width: '100%',
    maxWidth: 360,
    borderRadius: Radius.xl,
    borderWidth: 1,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 10,
  },
  dropdownHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm + 2,
    borderBottomWidth: 1,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  headerTitle: {
    fontSize: FontSize.sm,
    fontWeight: '800',
  },
  unreadPill: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: Radius.full,
  },
  unreadPillText: {
    fontSize: 10,
    fontWeight: '800',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  markAllBtn: {
    paddingHorizontal: 6,
    paddingVertical: 3,
  },
  markAllText: {
    fontSize: 11,
    fontWeight: '700',
  },
  scrollArea: {
    maxHeight: 340,
  },
  centerBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Spacing.xl,
    paddingHorizontal: Spacing.lg,
    gap: 6,
  },
  emptyTitle: {
    fontSize: FontSize.sm,
    fontWeight: '700',
  },
  emptySubtitle: {
    fontSize: FontSize.xs,
    textAlign: 'center',
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm + 2,
  },
  itemIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  itemContent: {
    flex: 1,
    minWidth: 0,
  },
  itemTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  itemTitle: {
    fontSize: FontSize.xs + 1,
    fontWeight: '700',
    flex: 1,
  },
  itemTime: {
    fontSize: 10,
  },
  itemMessage: {
    fontSize: FontSize.xs,
    marginTop: 2,
    lineHeight: 16,
  },
  unreadDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    marginTop: 6,
  },
  footerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: Spacing.sm + 4,
    borderTopWidth: 1,
  },
  footerBtnText: {
    fontSize: FontSize.xs + 1,
    fontWeight: '800',
  },
});
