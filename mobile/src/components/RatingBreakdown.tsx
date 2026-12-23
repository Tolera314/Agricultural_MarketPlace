import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors, FontSize, Radius, Spacing, useThemeColors } from '../constants/theme';
import type { RatingSummaryPayload } from '../services/socialApi';

export function RatingBreakdown({
  summary,
  label = 'Customer Reputation',
}: {
  summary?: RatingSummaryPayload | null;
  label?: string;
}) {
  const theme = useThemeColors();
  const total = summary?.totalReviews ?? 0;
  const avg = summary?.averageRating ?? null;
  const hasRatings = avg != null && avg > 0 && total > 0;
  const dist = summary?.distribution ?? {};

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: theme.surface, borderColor: theme.border },
      ]}
    >
      <View style={styles.leftCol}>
        <Text style={[styles.caption, { color: theme.textMuted }]}>{label}</Text>
        <View style={styles.scoreRow}>
          <Text style={[styles.scoreValue, { color: theme.text }]}>
            {hasRatings ? Number(avg).toFixed(1) : '—'}
          </Text>
          <Ionicons
            name="star"
            size={20}
            color={hasRatings ? Colors.gold : theme.textMuted}
          />
        </View>
        <Text style={[styles.reviewCount, { color: theme.textSecondary }]}>
          {hasRatings ? `${total} verified review${total === 1 ? '' : 's'}` : 'No ratings yet'}
        </Text>
      </View>

      <View style={styles.barsCol}>
        {[5, 4, 3, 2, 1].map((star) => {
          const count = Number(dist[String(star)] ?? 0);
          const pct = total > 0 ? Math.min(100, Math.round((count / total) * 100)) : 0;
          return (
            <View key={star} style={styles.barRow}>
              <Text style={[styles.starLabel, { color: theme.textSecondary }]}>{star}★</Text>
              <View style={[styles.track, { backgroundColor: theme.surfaceAlt }]}>
                <View
                  style={[
                    styles.fill,
                    {
                      width: `${pct}%`,
                      backgroundColor: count > 0 ? Colors.gold : 'transparent',
                    },
                  ]}
                />
              </View>
              <Text style={[styles.countLabel, { color: theme.textMuted }]}>{count}</Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.lg,
    borderRadius: Radius.xl,
    borderWidth: 1,
    padding: Spacing.lg,
  },
  leftCol: {
    width: 112,
    gap: 4,
  },
  caption: {
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  scoreRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  scoreValue: {
    fontSize: FontSize.xxxl,
    fontWeight: '800',
  },
  reviewCount: {
    fontSize: FontSize.xs,
    fontWeight: '600',
  },
  barsCol: {
    flex: 1,
    gap: 5,
  },
  barRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  starLabel: {
    width: 22,
    fontSize: 11,
    fontWeight: '700',
  },
  track: {
    flex: 1,
    height: 7,
    borderRadius: 4,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: 4,
  },
  countLabel: {
    width: 20,
    fontSize: 10,
    textAlign: 'right',
    fontWeight: '600',
  },
});
