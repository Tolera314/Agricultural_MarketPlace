import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { FreshnessState } from '../../types';
import { formatFreshnessLabel } from '../../utils/location';
import { Colors, FontSize, Radius, Spacing } from '../../constants/theme';

export interface LocationStatusBadgeProps {
  freshness?: FreshnessState | null;
  accuracyMeters?: number | null;
  recordedAt?: string | null;
  queuedCount?: number;
  backgroundActive?: boolean;
  compact?: boolean;
}

const BADGE_STYLE: Record<string, { bg: string; fg: string; label: string; icon: keyof typeof Ionicons.glyphMap }> = {
  LIVE: { bg: '#DCFCE7', fg: '#166534', label: 'Live GPS', icon: 'radio' },
  STALE: { bg: '#FEF3C7', fg: '#92400E', label: 'Stale GPS', icon: 'time-outline' },
  OFFLINE: { bg: '#FEE2E2', fg: '#991B1B', label: 'Offline', icon: 'cloud-offline-outline' },
  REVOKED: { bg: '#F3F4F6', fg: '#4B5563', label: 'Sharing Paused', icon: 'pause-circle-outline' },
  UNAVAILABLE: { bg: '#F3F4F6', fg: '#4B5563', label: 'GPS Unavailable', icon: 'locate-outline' },
};

export function LocationStatusBadge({
  freshness = 'UNAVAILABLE',
  accuracyMeters,
  recordedAt,
  queuedCount = 0,
  backgroundActive,
  compact = false,
}: LocationStatusBadgeProps) {
  const key = String(freshness || 'UNAVAILABLE').toUpperCase();
  const cfg = BADGE_STYLE[key] ?? BADGE_STYLE.UNAVAILABLE;

  return (
    <View style={styles.wrap}>
      <View style={[styles.pill, { backgroundColor: cfg.bg }]}>
        <Ionicons name={cfg.icon} size={13} color={cfg.fg} />
        <Text style={[styles.pillText, { color: cfg.fg }]}>{cfg.label}</Text>
      </View>

      {typeof accuracyMeters === 'number' && Number.isFinite(accuracyMeters) && (
        <View style={styles.metaPill}>
          <Text style={styles.metaText}>±{Math.round(accuracyMeters)}m</Text>
        </View>
      )}

      {!compact && recordedAt ? (
        <Text style={styles.timeText}>{formatFreshnessLabel(recordedAt)}</Text>
      ) : null}

      {queuedCount > 0 && (
        <View style={[styles.pill, { backgroundColor: '#FEF3C7' }]}>
          <Ionicons name="cloud-upload-outline" size={12} color="#92400E" />
          <Text style={[styles.pillText, { color: '#92400E' }]}>{queuedCount} queued</Text>
        </View>
      )}

      {!compact && backgroundActive === false && key === 'LIVE' ? (
        <Text style={styles.bgNote}>Foreground tracking active (keep app open for continuous updates)</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: Radius.full,
  },
  pillText: {
    fontSize: FontSize.xs,
    fontWeight: '700',
  },
  metaPill: {
    backgroundColor: Colors.surfaceAlt,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: Radius.full,
  },
  metaText: {
    fontSize: FontSize.xs,
    fontWeight: '600',
    color: Colors.textSecondary,
  },
  timeText: {
    fontSize: FontSize.xs,
    color: Colors.textMuted,
    marginLeft: 2,
  },
  bgNote: {
    width: '100%',
    fontSize: FontSize.xs,
    color: Colors.textMuted,
    marginTop: 2,
  },
});
