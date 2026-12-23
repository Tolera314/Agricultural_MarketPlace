import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { FontSize, Radius, Spacing, useThemeColors } from '../../constants/theme';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import {
  dismissFailedOfflineAction,
  FailedOfflineAction,
  flushOfflineActions,
  getFailedOfflineActions,
  getQueuedOfflineActions,
  subscribeOfflineActionQueue,
} from '../../services/offlineActionQueue';

export function OfflineQueueBanner({ onFlushed }: { onFlushed?: () => void }) {
  const theme = useThemeColors();
  const { user } = useAuth();
  const { showToast, isOffline } = useToast();

  const [queuedCount, setQueuedCount] = useState(0);
  const [failedItems, setFailedItems] = useState<FailedOfflineAction[]>([]);
  const [syncing, setSyncing] = useState(false);

  const refreshState = useCallback(async () => {
    if (!user?.id) {
      setQueuedCount(0);
      setFailedItems([]);
      return;
    }
    const [q, f] = await Promise.all([
      getQueuedOfflineActions(user.id),
      getFailedOfflineActions(user.id),
    ]);
    setQueuedCount(q.length);
    setFailedItems(f);
  }, [user?.id]);

  useEffect(() => {
    void refreshState();
    return subscribeOfflineActionQueue(() => {
      void refreshState();
    });
  }, [refreshState]);

  const handleFlush = async () => {
    if (!user?.id || syncing) return;
    setSyncing(true);
    try {
      const res = await flushOfflineActions(user.id);
      await refreshState();
      if (res.synced > 0) {
        showToast(`Synced ${res.synced} queued field action(s).`, 'success');
        onFlushed?.();
      } else if (res.failed > 0) {
        showToast('Some queued actions need attention below.', 'warning');
      }
    } finally {
      setSyncing(false);
    }
  };

  if (queuedCount === 0 && failedItems.length === 0) return null;

  return (
    <View style={styles.wrap}>
      {queuedCount > 0 ? (
        <View
          style={[
            styles.banner,
            { backgroundColor: theme.warningBg, borderColor: theme.warning },
          ]}
        >
          <Ionicons name="cloud-upload-outline" size={16} color={theme.warning} />
          <Text style={[styles.text, { color: theme.warning }]}>
            {queuedCount} queued field update(s) {isOffline ? 'waiting for signal' : 'ready to sync'}
          </Text>
          {!isOffline ? (
            <TouchableOpacity
              disabled={syncing}
              onPress={() => void handleFlush()}
              style={[styles.btn, { backgroundColor: theme.warning }]}
            >
              <Text style={styles.btnText}>{syncing ? 'Syncing…' : 'Sync Now'}</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      ) : null}

      {failedItems.map((item) => (
        <View
          key={item.id}
          style={[
            styles.banner,
            { backgroundColor: theme.dangerBg, borderColor: theme.danger },
          ]}
        >
          <Ionicons name="alert-circle-outline" size={16} color={theme.danger} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.text, { color: theme.danger }]}>{item.label} failed</Text>
            <Text style={[styles.subText, { color: theme.textSecondary }]}>
              {item.errorMessage}
            </Text>
          </View>
          <TouchableOpacity
            onPress={() => user?.id && void dismissFailedOfflineAction(user.id, item.id)}
            style={styles.dismissBtn}
          >
            <Text style={[styles.dismissText, { color: theme.danger }]}>Dismiss</Text>
          </TouchableOpacity>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: Spacing.xs,
    marginBottom: Spacing.md,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    borderWidth: 1,
    borderRadius: Radius.lg,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
  },
  text: {
    flex: 1,
    fontSize: FontSize.xs,
    fontWeight: '700',
  },
  subText: {
    fontSize: 11,
    marginTop: 2,
  },
  btn: {
    borderRadius: Radius.full,
    paddingHorizontal: Spacing.md,
    paddingVertical: 5,
  },
  btnText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
  },
  dismissBtn: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
  },
  dismissText: {
    fontSize: 11,
    fontWeight: '800',
  },
});
