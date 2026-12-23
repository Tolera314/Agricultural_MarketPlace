import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { farmerApi } from '../services/farmerApi';
import { extractList, unwrapResponse } from '../utils/format';
import { FontSize, Radius, Spacing, useThemeColors } from '../constants/theme';
import { triggerLayoutTransition, useReducedMotion } from '../utils/motion';
import { FarmerAnalytics, FarmerAnalyticsBucket } from '../types';

type Period = 'week' | 'month' | 'year';

const PERIODS: { key: Period; label: string }[] = [
  { key: 'week', label: 'Week' },
  { key: 'month', label: 'Month' },
  { key: 'year', label: 'Year' },
];

const BAR_COLORS = ['#10B981', '#3B82F6', '#F59E0B', '#8B5CF6', '#EF4444', '#06B6D4'];

function formatETB(v: number): string {
  if (v >= 1_000_000) return `ETB ${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1000) return `ETB ${(v / 1000).toFixed(v % 1000 === 0 ? 0 : 1)}k`;
  return `ETB ${v.toLocaleString()}`;
}

export function RevenueChart({ reloadToken = 0 }: { reloadToken?: number }) {
  const theme = useThemeColors();
  const reducedMotion = useReducedMotion();
  const [period, setPeriod] = useState<Period>('week');
  const [series, setSeries] = useState<FarmerAnalyticsBucket[]>([]);
  const [total, setTotal] = useState(0);
  const [growth, setGrowth] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (p: Period) => {
      setLoading(true);
      setError(null);
      try {
        const res = await farmerApi.analytics(p);
        const data = unwrapResponse<FarmerAnalytics>(res);
        // Backend returns `series`; tolerate the web shape (`bars`) too.
        const buckets =
          (Array.isArray(data?.series) && data.series.length > 0 ? data.series : null) ||
          extractList<FarmerAnalyticsBucket>(data, 'bars', 'series');
        triggerLayoutTransition(reducedMotion);
        setSeries(buckets);
        setTotal(
          typeof data?.totalRevenue === 'number'
            ? data.totalRevenue
            : buckets.reduce((s, b) => s + (b.value || 0), 0)
        );
        setGrowth(typeof data?.growthPct === 'number' ? data.growthPct : (data?.growth ?? null));
      } catch {
        setSeries([]);
        setTotal(0);
        setGrowth(null);
        setError('Unable to load revenue analytics.');
      } finally {
        setLoading(false);
      }
    },
    [reducedMotion]
  );

  useEffect(() => {
    void load(period);
  }, [period, reloadToken, load]);

  const maxVal = series.length > 0 ? Math.max(...series.map((d) => d.value || 0), 0) : 0;

  return (
    <View>
      <View style={styles.headerRow}>
        <View>
          <Text style={[styles.caption, { color: theme.textMuted }]}>Revenue Analytics</Text>
          <Text style={[styles.total, { color: theme.text }]}>
            {loading ? '…' : error ? '—' : formatETB(total)}
          </Text>
        </View>
        <View style={styles.periodRow}>
          {PERIODS.map((p) => {
            const active = period === p.key;
            return (
              <TouchableOpacity
                key={p.key}
                style={[
                  styles.periodBtn,
                  { borderColor: theme.border, backgroundColor: theme.surface },
                  active && { backgroundColor: theme.primary, borderColor: theme.primary },
                ]}
                onPress={() => setPeriod(p.key)}
              >
                <Text
                  style={[
                    styles.periodText,
                    { color: theme.primary },
                    active && { color: theme.primaryOnDarkText },
                  ]}
                >
                  {p.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {error ? (
        <TouchableOpacity
          style={[styles.chartBox, { borderColor: theme.border }]}
          onPress={() => void load(period)}
        >
          <Text style={[styles.errorText, { color: theme.danger }]}>{error}</Text>
          <Text style={[styles.retryText, { color: theme.primary }]}>Tap to retry</Text>
        </TouchableOpacity>
      ) : loading ? (
        <View
          style={[
            styles.chartBox,
            { borderColor: theme.border, alignItems: 'center', justifyContent: 'center' },
          ]}
        >
          <Text style={[styles.muted, { color: theme.textMuted }]}>Loading revenue chart…</Text>
        </View>
      ) : series.length === 0 ? (
        <View
          style={[
            styles.chartBox,
            { borderColor: theme.border, alignItems: 'center', justifyContent: 'center' },
          ]}
        >
          <Text style={[styles.muted, { color: theme.textMuted }]}>
            No revenue data recorded for this period yet.
          </Text>
        </View>
      ) : (
        <View style={styles.chartArea}>
          {series.map((d, i) => {
            const pct = maxVal > 0 ? Math.max(4, Math.round(((d.value || 0) / maxVal) * 100)) : 4;
            return (
              <View key={`${period}-${d.label}-${i}`} style={styles.barCol}>
                <View style={styles.barTrack}>
                  <View
                    style={[
                      styles.bar,
                      {
                        height: `${pct}%`,
                        backgroundColor: BAR_COLORS[i % BAR_COLORS.length],
                      },
                    ]}
                  />
                </View>
                <Text style={[styles.barLabel, { color: theme.textMuted }]} numberOfLines={1}>
                  {d.label}
                </Text>
              </View>
            );
          })}
        </View>
      )}

      <View style={[styles.footerRow, { borderTopColor: theme.border }]}>
        <Ionicons name="trending-up" size={14} color={theme.success} />
        <Text style={[styles.footerText, { color: theme.success }]}>
          {growth == null
            ? 'No prior period to compare'
            : `${growth >= 0 ? '+' : ''}${growth}% vs previous ${
                period === 'week' ? 'week' : period === 'month' ? 'month' : 'year'
              }`}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: Spacing.sm,
  },
  caption: {
    fontSize: 11,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  total: { fontSize: FontSize.xl, fontWeight: '800' },
  periodRow: { flexDirection: 'row', gap: 4 },
  periodBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radius.full,
    borderWidth: 1,
  },
  periodText: { fontSize: 11, fontWeight: '700' },
  chartBox: {
    height: 150,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: Radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.md,
  },
  chartArea: {
    height: 150,
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 6,
    paddingBottom: 4,
  },
  barCol: { flex: 1, alignItems: 'center', height: '100%', justifyContent: 'flex-end' },
  barTrack: { flex: 1, width: '100%', justifyContent: 'flex-end', minHeight: 8 },
  bar: { width: '100%', borderTopLeftRadius: 6, borderTopRightRadius: 6, minHeight: 4 },
  barLabel: { fontSize: 9, marginTop: 4 },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: Spacing.sm,
    paddingTop: Spacing.sm,
    borderTopWidth: 1,
  },
  footerText: { fontSize: 11, fontWeight: '700' },
  muted: { fontSize: 11, textAlign: 'center' },
  errorText: { fontSize: 11, fontWeight: '700', textAlign: 'center' },
  retryText: { fontSize: 11, fontWeight: '700', marginTop: 6 },
});
