import React, { useCallback, useEffect, useState } from 'react';
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../../contexts/AuthContext';
import { useToast } from '../../../contexts/ToastContext';
import {
  RatingReviewItem,
  socialApi,
  WorkerPublicRatingsResponse,
} from '../../../services/socialApi';
import { getErrorMessage, unwrapResponse } from '../../../utils/format';
import { RatingBreakdown } from '../../../components/RatingBreakdown';
import { ReportModal } from '../../../components/ReportModal';
import {
  Avatar,
  Button,
  Card,
  Divider,
  EmptyState,
  ErrorView,
  LoadingView,
  Row,
  StatusBadge,
} from '../../../components/ui';
import { Colors, FontSize, Radius, Spacing, useThemeColors } from '../../../constants/theme';

type WorkerRatingsEnvelope = WorkerPublicRatingsResponse & {
  page?: number;
  limit?: number;
  totalPages?: number;
};

export default function WorkerReputationScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const workerId = String(id || '').trim();
  const router = useRouter();
  const theme = useThemeColors();
  const insets = useSafeAreaInsets();
  const { isAuthenticated } = useAuth();
  const { showToast } = useToast();

  const [profile, setProfile] = useState<WorkerPublicRatingsResponse['worker'] | null>(null);
  const [summary, setSummary] = useState<WorkerPublicRatingsResponse['summary'] | null>(null);
  const [reviews, setReviews] = useState<RatingReviewItem[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reportOpen, setReportOpen] = useState(false);

  const fetchPage = useCallback(
    async (nextPage: number, mode: 'initial' | 'refresh' | 'more') => {
      if (!workerId) {
        setError('Worker ID is missing.');
        setLoading(false);
        return;
      }

      if (mode === 'initial') setLoading(true);
      if (mode === 'refresh') setRefreshing(true);
      if (mode === 'more') setLoadingMore(true);

      try {
        const res = await socialApi.getWorkerRatings(workerId, nextPage, 10);
        const data = unwrapResponse<WorkerRatingsEnvelope>(res);
        if (!data) {
          throw new Error('Failed to load delivery courier profile.');
        }
        setProfile(data.worker ?? null);
        setSummary(data.summary ?? null);

        const incomingReviews = Array.isArray(data.reviews) ? data.reviews : [];
        if (nextPage === 1) {
          setReviews(incomingReviews);
        } else {
          setReviews((prev) => {
            const seen = new Set(prev.map((r) => r.id));
            return [...prev, ...incomingReviews.filter((r) => !seen.has(r.id))];
          });
        }

        const resolvedPage = data.pagination?.page ?? data.page ?? nextPage;
        const resolvedTotal = data.pagination?.totalPages ?? data.totalPages ?? 1;
        setPage(resolvedPage);
        setTotalPages(Math.max(1, resolvedTotal));
        setError(null);
      } catch (err) {
        setError(getErrorMessage(err, 'Failed to load delivery courier profile.'));
      } finally {
        setLoading(false);
        setRefreshing(false);
        setLoadingMore(false);
      }
    },
    [workerId]
  );

  useEffect(() => {
    void fetchPage(1, 'initial');
  }, [fetchPage]);

  const handleOpenReport = () => {
    if (!isAuthenticated) {
      router.push({
        pathname: '/(auth)/login',
        params: { redirect: `/shared/worker/${workerId}` },
      });
      return;
    }
    setReportOpen(true);
  };

  if (loading && !profile) {
    return <LoadingView label="Loading courier reputation…" />;
  }

  if (error && !profile) {
    return <ErrorView message={error} onRetry={() => void fetchPage(1, 'initial')} />;
  }

  if (!profile) {
    return (
      <EmptyState
        icon="bicycle-outline"
        title="Courier profile not found"
        subtitle="This delivery worker account is unavailable."
        action={<Button title="Go Back" variant="outline" onPress={() => router.back()} />}
      />
    );
  }

  const cities = Array.isArray(profile.operatingCities)
    ? profile.operatingCities.filter((c) => typeof c === 'string' && c.trim().length > 0)
    : [];

  return (
    <View style={[styles.root, { backgroundColor: theme.background }]}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={[
          styles.content,
          { paddingTop: Math.max(Spacing.lg, insets.top + Spacing.sm), paddingBottom: insets.bottom + 40 },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void fetchPage(1, 'refresh')}
            tintColor={theme.primary}
          />
        }
      >
        <View style={styles.topBar}>
          <TouchableOpacity
            onPress={() => router.back()}
            style={[styles.backBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
            accessibilityRole="button"
            accessibilityLabel="Go back"
          >
            <Ionicons name="arrow-back" size={18} color={theme.text} />
            <Text style={[styles.backText, { color: theme.text }]}>Back</Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={handleOpenReport}
            style={[
              styles.reportBtn,
              { backgroundColor: theme.dangerBg, borderColor: theme.danger },
            ]}
            accessibilityRole="button"
            accessibilityLabel="Report courier"
          >
            <Ionicons name="flag-outline" size={15} color={theme.danger} />
            <Text style={[styles.reportText, { color: theme.danger }]}>Report Courier</Text>
          </TouchableOpacity>
        </View>

        <Card>
          <Row style={{ gap: Spacing.md, alignItems: 'center' }}>
            <Avatar uri={profile.avatarUrl} name={profile.fullName} size={64} />
            <View style={{ flex: 1, gap: 4 }}>
              <Row style={{ gap: Spacing.xs, flexWrap: 'wrap' }}>
                <Text style={[styles.name, { color: theme.text }]}>{profile.fullName}</Text>
                {profile.isVerified ? (
                  <Ionicons name="checkmark-circle" size={18} color={theme.primary} />
                ) : null}
              </Row>
              <Text style={[styles.roleLine, { color: theme.textSecondary }]}>
                Verified AgriMarket Delivery Courier
              </Text>
              <StatusBadge status={profile.isVerified ? 'VERIFIED' : 'PENDING'} />
            </View>
          </Row>

          <Divider />

          <View style={styles.metricsGrid}>
            <View style={[styles.metricTile, { backgroundColor: theme.surfaceAlt }]}>
              <Ionicons name="car-outline" size={18} color={theme.primary} />
              <Text style={[styles.metricLabel, { color: theme.textMuted }]}>Vehicle</Text>
              <Text style={[styles.metricValue, { color: theme.text }]}>
                {String(profile.vehicleType || 'Courier').replace(/_/g, ' ')}
              </Text>
            </View>

            <View style={[styles.metricTile, { backgroundColor: theme.surfaceAlt }]}>
              <Ionicons name="checkmark-done-outline" size={18} color={theme.primary} />
              <Text style={[styles.metricLabel, { color: theme.textMuted }]}>Completed Jobs</Text>
              <Text style={[styles.metricValue, { color: theme.text }]}>
                {Number(profile.completedDeliveries || 0)}
              </Text>
            </View>
          </View>

          {cities.length > 0 ? (
            <View style={styles.citiesWrap}>
              <Text style={[styles.citiesTitle, { color: theme.textSecondary }]}>
                Operating Corridors
              </Text>
              <View style={styles.cityChips}>
                {cities.map((city) => (
                  <View
                    key={city}
                    style={[
                      styles.cityChip,
                      { backgroundColor: theme.primaryTint, borderColor: theme.border },
                    ]}
                  >
                    <Ionicons name="location-outline" size={12} color={theme.primary} />
                    <Text style={[styles.cityText, { color: theme.primary }]}>{city}</Text>
                  </View>
                ))}
              </View>
            </View>
          ) : null}

          <Text style={[styles.privacyNote, { color: theme.textMuted }]}>
            Privacy shield active: personal phone numbers, coordinates, and payout balances are never
            shown on public courier profiles.
          </Text>
        </Card>

        <View style={{ marginTop: Spacing.md }}>
          <RatingBreakdown summary={summary} label="Courier Reputation" />
        </View>

        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>Buyer Reviews</Text>
          <Text style={[styles.sectionCount, { color: theme.textMuted }]}>
            {summary?.totalReviews ?? reviews.length} total
          </Text>
        </View>

        {reviews.length === 0 ? (
          <Card>
            <EmptyState
              icon="star-outline"
              title="No buyer reviews yet"
              subtitle="Verified delivery ratings appear here once buyers rate completed trips."
            />
          </Card>
        ) : (
          reviews.map((rev) => {
            const reviewerName =
              rev.reviewer?.fullName || rev.customer?.fullName || 'Verified Buyer';
            return (
              <Card key={rev.id} style={styles.reviewCard}>
                <Row style={{ justifyContent: 'space-between', marginBottom: 6 }}>
                  <Row style={{ gap: Spacing.xs }}>
                    <Avatar uri={rev.reviewer?.avatarUrl} name={reviewerName} size={28} />
                    <Text style={[styles.reviewerName, { color: theme.text }]}>
                      {reviewerName}
                    </Text>
                  </Row>
                  <Row style={{ gap: 2 }}>
                    {[1, 2, 3, 4, 5].map((star) => (
                      <Ionicons
                        key={star}
                        name={star <= rev.rating ? 'star' : 'star-outline'}
                        size={14}
                        color={star <= rev.rating ? Colors.gold : theme.textMuted}
                      />
                    ))}
                  </Row>
                </Row>

                {rev.review ? (
                  <Text style={[styles.reviewBody, { color: theme.text }]}>{rev.review}</Text>
                ) : (
                  <Text style={[styles.reviewEmptyBody, { color: theme.textMuted }]}>
                    Rated without written feedback.
                  </Text>
                )}

                {rev.reply ? (
                  <View
                    style={[
                      styles.replyBox,
                      { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
                    ]}
                  >
                    <Text style={[styles.replyAuthor, { color: theme.primary }]}>
                      Courier Reply
                    </Text>
                    <Text style={[styles.replyText, { color: theme.textSecondary }]}>
                      {rev.reply}
                    </Text>
                  </View>
                ) : null}

                <Text style={[styles.reviewDate, { color: theme.textMuted }]}>
                  {new Date(rev.createdAt).toLocaleDateString()}
                </Text>
              </Card>
            );
          })
        )}

        {page < totalPages ? (
          <Button
            title="Load More Reviews"
            variant="outline"
            loading={loadingMore}
            onPress={() => void fetchPage(page + 1, 'more')}
            style={{ marginTop: Spacing.md }}
          />
        ) : null}

        <View style={{ height: 48 }} />
      </ScrollView>

      <ReportModal
        visible={reportOpen}
        target={{
          targetType: 'DELIVERY_WORKER',
          targetId: profile.id,
          targetLabel: profile.fullName,
        }}
        onClose={() => setReportOpen(false)}
        onSubmitted={() => {
          showToast('Report submitted to AgriMarket moderation.', 'success');
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { padding: Spacing.lg, paddingTop: Spacing.xl },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: Spacing.md,
    paddingVertical: 8,
    borderRadius: Radius.full,
    borderWidth: 1,
  },
  backText: { fontSize: FontSize.sm, fontWeight: '700' },
  reportBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: Spacing.md,
    paddingVertical: 8,
    borderRadius: Radius.full,
    borderWidth: 1,
  },
  reportText: { fontSize: FontSize.xs, fontWeight: '700' },
  name: { fontSize: FontSize.lg, fontWeight: '800' },
  roleLine: { fontSize: FontSize.xs, fontWeight: '600' },
  metricsGrid: { flexDirection: 'row', gap: Spacing.sm },
  metricTile: {
    flex: 1,
    padding: Spacing.md,
    borderRadius: Radius.lg,
    gap: 4,
  },
  metricLabel: { fontSize: 11, fontWeight: '700', textTransform: 'uppercase' },
  metricValue: { fontSize: FontSize.md, fontWeight: '800' },
  citiesWrap: { marginTop: Spacing.md, gap: Spacing.xs },
  citiesTitle: { fontSize: FontSize.xs, fontWeight: '700' },
  cityChips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs },
  cityChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.full,
    borderWidth: 1,
  },
  cityText: { fontSize: FontSize.xs, fontWeight: '700' },
  privacyNote: { fontSize: 11, marginTop: Spacing.md, lineHeight: 16 },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: Spacing.lg,
    marginBottom: Spacing.sm,
  },
  sectionTitle: { fontSize: FontSize.md, fontWeight: '800' },
  sectionCount: { fontSize: FontSize.xs, fontWeight: '700' },
  reviewCard: { marginBottom: Spacing.sm },
  reviewerName: { fontSize: FontSize.sm, fontWeight: '700' },
  reviewBody: { fontSize: FontSize.sm, lineHeight: 20, marginTop: 4 },
  reviewEmptyBody: { fontSize: FontSize.xs, fontStyle: 'italic', marginTop: 4 },
  replyBox: {
    marginTop: Spacing.sm,
    padding: Spacing.sm,
    borderRadius: Radius.md,
    borderWidth: 1,
    gap: 2,
  },
  replyAuthor: { fontSize: FontSize.xs, fontWeight: '800' },
  replyText: { fontSize: FontSize.xs, lineHeight: 18 },
  reviewDate: { fontSize: 11, marginTop: Spacing.sm },
});
