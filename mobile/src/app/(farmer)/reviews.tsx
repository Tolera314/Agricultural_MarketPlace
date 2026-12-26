import React, { useCallback, useState } from 'react';
import { KeyboardAvoidingView, Platform, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useToast } from '../../contexts/ToastContext';
import { useAsyncResource } from '../../hooks/useAsyncResource';
import { farmerApi } from '../../services/farmerApi';
import { RatingSummaryPayload } from '../../services/socialApi';
import { extractList, getErrorMessage } from '../../utils/format';
import { ChipSelector } from '../../components/ChipSelector';
import { RatingBreakdown } from '../../components/RatingBreakdown';
import { Button, Card, EmptyState, ErrorView, Input, LoadingView, ScreenHeader } from '../../components/ui';
import { Colors, FontSize, Radius, Spacing, useThemeColors } from '../../constants/theme';
import { Review } from '../../types';

type ReviewFilter = 'ALL' | 'NEEDS_REPLY' | 'REPLIED' | '5' | '4' | '3' | '2' | '1';

const REVIEW_FILTERS: readonly { value: ReviewFilter; label: string }[] = [
  { value: 'ALL', label: 'All' },
  { value: 'NEEDS_REPLY', label: 'Needs Reply' },
  { value: 'REPLIED', label: 'Replied' },
  { value: '5', label: '5★' },
  { value: '4', label: '4★' },
  { value: '3', label: '3★' },
  { value: '2', label: '2★' },
  { value: '1', label: '1★' },
];

interface FarmerReviewsPayload {
  summary: RatingSummaryPayload | null;
  reviews: Review[];
}

export default function FarmerReviewsScreen() {
  const theme = useThemeColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { showToast } = useToast();

  const [filter, setFilter] = useState<ReviewFilter>('ALL');
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [submittingId, setSubmittingId] = useState<string | null>(null);

  const fetchReviews = useCallback(async (): Promise<FarmerReviewsPayload> => {
    const res = await farmerApi.reviews();
    const env = res as { summary?: RatingSummaryPayload };
    return {
      summary: env?.summary ?? null,
      reviews: extractList<Review>(res, 'reviews', 'items'),
    };
  }, []);

  const { data, loading, refreshing, error, reload, refresh } = useAsyncResource(
    fetchReviews,
    'Failed to load customer reviews.'
  );

  if (loading && !data) return <LoadingView label="Loading reviews…" />;
  if (error && !data) return <ErrorView message={error} onRetry={reload} />;

  const reviews = data?.reviews ?? [];
  const totalReviews = data?.summary?.totalReviews ?? reviews.length;
  const avg =
    data?.summary?.averageRating ??
    (reviews.length > 0
      ? Number((reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length).toFixed(1))
      : null);

  const filtered = reviews.filter((r) => {
    if (filter === 'ALL') return true;
    if (filter === 'NEEDS_REPLY') return !r.reply;
    if (filter === 'REPLIED') return Boolean(r.reply);
    return Math.round(r.rating) === Number(filter);
  });

  const handleReply = async (reviewId: string) => {
    const text = (replyDrafts[reviewId] || '').trim();
    if (!text) {
      showToast('Enter a reply before submitting.', 'warning');
      return;
    }
    setSubmittingId(reviewId);
    try {
      await farmerApi.replyReview(reviewId, text);
      setReplyDrafts((prev) => ({ ...prev, [reviewId]: '' }));
      showToast('Public reply published.', 'success');
      reload();
    } catch (e) {
      showToast(getErrorMessage(e, 'Could not publish reply.'), 'error');
    } finally {
      setSubmittingId(null);
    }
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: theme.background }}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
    <ScrollView
      style={[styles.screen, { backgroundColor: theme.background }]}
      contentContainerStyle={[
        styles.content,
        {
          paddingTop: Math.max(Spacing.lg, insets.top + Spacing.sm),
          paddingBottom: insets.bottom + 80,
        },
      ]}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={theme.primary} />
      }
    >
      <ScreenHeader
        title="Customer Reviews"
        subtitle="Verified feedback & public replies"
        right={
          <TouchableOpacity
            onPress={() => router.back()}
            style={[styles.backBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
          >
            <Ionicons name="arrow-back" size={18} color={theme.text} />
          </TouchableOpacity>
        }
      />

      <RatingBreakdown
        summary={{
          averageRating: avg,
          totalReviews,
          distribution: data?.summary?.distribution ?? {},
        }}
        label="Overall Farm Reputation"
      />

      <View style={{ marginVertical: Spacing.md }}>
        <ChipSelector options={REVIEW_FILTERS} value={filter} onChange={setFilter} horizontal />
      </View>

      {filtered.length === 0 ? (
        <EmptyState
          icon="star-outline"
          title={reviews.length === 0 ? 'No customer reviews yet' : 'No matching reviews'}
          subtitle={
            reviews.length === 0
              ? 'Buyer ratings from completed deliveries appear here.'
              : 'Try a different filter chip above.'
          }
        />
      ) : (
        <View style={styles.listGap}>
          {filtered.map((rev) => (
            <Card key={rev.id} style={styles.revCard}>
              <View style={styles.revTop}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.buyerName, { color: theme.text }]}>
                    {rev.buyer || rev.reviewerName || 'Verified Buyer'}
                  </Text>
                  <Text style={[styles.revMeta, { color: theme.textMuted }]}>
                    {rev.product || rev.productName || 'Farm Order'}
                    {rev.date ? ` · ${rev.date}` : ''}
                  </Text>
                </View>
                <View style={[styles.starPill, { backgroundColor: theme.warningBg }]}>
                  <Ionicons name="star" size={13} color={Colors.gold} />
                  <Text style={[styles.starVal, { color: theme.text }]}>
                    {Number(rev.rating).toFixed(1)}
                  </Text>
                </View>
              </View>

              {rev.comment ? (
                <View style={[styles.quoteBox, { backgroundColor: theme.surfaceAlt }]}>
                  <Text style={[styles.quoteText, { color: theme.textSecondary }]}>
                    &ldquo;{rev.comment}&rdquo;
                  </Text>
                </View>
              ) : null}

              {rev.reply ? (
                <View style={[styles.replyBox, { borderLeftColor: theme.primary }]}>
                  <Text style={[styles.replyHeading, { color: theme.primary }]}>
                    Your Public Reply
                  </Text>
                  <Text style={[styles.replyBody, { color: theme.textSecondary }]}>
                    {rev.reply}
                  </Text>
                </View>
              ) : (
                <View style={styles.composerRow}>
                  <View style={{ flex: 1 }}>
                    <Input
                      placeholder="Write a polite public reply…"
                      value={replyDrafts[rev.id] || ''}
                      onChangeText={(txt) =>
                        setReplyDrafts((prev) => ({ ...prev, [rev.id]: txt }))
                      }
                      style={{ marginBottom: 0 }}
                    />
                  </View>
                  <Button
                    title={submittingId === rev.id ? '…' : 'Reply'}
                    loading={submittingId === rev.id}
                    disabled={submittingId === rev.id || !(replyDrafts[rev.id] || '').trim()}
                    onPress={() => void handleReply(rev.id)}
                  />
                </View>
              )}
            </Card>
          ))}
        </View>
      )}

      <View style={{ height: 100 }} />
    </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: Spacing.lg },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: Radius.full,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listGap: { gap: Spacing.md },
  revCard: { gap: Spacing.sm },
  revTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: Spacing.sm },
  buyerName: { fontSize: FontSize.sm, fontWeight: '800' },
  revMeta: { fontSize: FontSize.xs, marginTop: 2 },
  starPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: Radius.full,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  starVal: { fontSize: FontSize.xs, fontWeight: '800' },
  quoteBox: { borderRadius: Radius.lg, padding: Spacing.md },
  quoteText: { fontSize: FontSize.xs, lineHeight: 18 },
  replyBox: { borderLeftWidth: 3, paddingLeft: Spacing.md, paddingVertical: 2 },
  replyHeading: { fontSize: FontSize.xs, fontWeight: '800', marginBottom: 2 },
  replyBody: { fontSize: FontSize.xs, lineHeight: 17 },
  composerRow: { flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.sm, paddingTop: 4 },
});
