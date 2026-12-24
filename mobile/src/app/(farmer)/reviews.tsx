import React, { useCallback, useState } from 'react';
import { Alert, FlatList, RefreshControl, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { farmerApi } from '../../services/farmerApi';
import { useAsyncResource } from '../../hooks/useAsyncResource';
import { extractList, getErrorMessage } from '../../utils/format';
import { Button, Card, EmptyState, ErrorView, LoadingView, ScreenHeader } from '../../components/ui';
import { Colors, FontSize, Radius, Spacing } from '../../constants/theme';
import { Review } from '../../types';

function Stars({ rating }: { rating: number }) {
  return (
    <View style={styles.starsRow}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Ionicons
          key={i}
          name={i <= rating ? 'star' : 'star-outline'}
          size={14}
          color={i <= rating ? Colors.warning : Colors.textMuted}
        />
      ))}
    </View>
  );
}

function ReviewCard({
  item,
  onReply,
}: {
  item: Review;
  onReply: (id: string, reply: string) => Promise<void>;
}) {
  const [replyText, setReplyText] = useState('');
  const [replying, setReplying] = useState(false);

  const submitReply = async () => {
    const text = replyText.trim();
    if (!text) return;
    setReplying(true);
    try {
      await onReply(item.id, text);
      setReplyText('');
    } finally {
      setReplying(false);
    }
  };

  return (
    <Card>
      <View style={styles.cardHeader}>
        <View style={{ flex: 1 }}>
          <Text style={styles.buyer}>{item.buyer || item.reviewerName || 'Verified Buyer'}</Text>
          <Text style={styles.product}>{item.productName || item.product || 'Farm order'}</Text>
        </View>
        <Stars rating={item.rating} />
      </View>
      {item.comment ? <Text style={styles.comment}>{item.comment}</Text> : null}
      {item.date ? <Text style={styles.date}>{item.date}</Text> : null}

      {item.reply ? (
        <View style={styles.replyBox}>
          <Text style={styles.replyLabel}>Your reply</Text>
          <Text style={styles.replyText}>{item.reply}</Text>
        </View>
      ) : (
        <View style={styles.replyForm}>
          <TextInput
            style={styles.replyInput}
            placeholder="Write a public reply…"
            placeholderTextColor={Colors.textMuted}
            value={replyText}
            onChangeText={setReplyText}
            multiline
          />
          <Button
            title="Reply"
            variant="outline"
            onPress={submitReply}
            loading={replying}
            disabled={!replyText.trim()}
            style={styles.replyBtn}
          />
        </View>
      )}
    </Card>
  );
}

export default function FarmerReviewsScreen() {
  const fetchReviews = useCallback(async (): Promise<Review[]> => {
    const res = await farmerApi.reviews();
    return extractList<Review>(res, 'reviews', 'data', 'items');
  }, []);

  const { data, loading, refreshing, error, reload, refresh } = useAsyncResource(
    fetchReviews,
    'Failed to load reviews.'
  );
  const items = data ?? [];

  const reply = async (id: string, text: string) => {
    try {
      await farmerApi.replyReview(id, text);
      reload();
    } catch (e: unknown) {
      Alert.alert('Reply failed', getErrorMessage(e, 'Could not submit reply.'));
    }
  };

  if (loading && !data) return <LoadingView label="Loading reviews…" />;
  if (error && items.length === 0) return <ErrorView message={error} onRetry={reload} />;

  return (
    <FlatList
      style={styles.screen}
      contentContainerStyle={styles.content}
      data={items}
      keyExtractor={(r) => r.id}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={Colors.primary} />}
      ListHeaderComponent={
        <ScreenHeader
          title="Customer Reviews"
          subtitle="Ratings and feedback left by buyers after delivery"
        />
      }
      ListEmptyComponent={
        <EmptyState
          icon="star-outline"
          title="No reviews yet"
          subtitle="Verified buyer reviews will appear here after completed deliveries."
        />
      }
      renderItem={({ item }) => <ReviewCard item={item} onReply={reply} />}
    />
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.md, paddingBottom: Spacing.xl, gap: Spacing.md, flexGrow: 1 },
  cardHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm },
  buyer: { fontSize: FontSize.sm, fontWeight: '800', color: Colors.text },
  product: { fontSize: FontSize.xs, color: Colors.textMuted, marginTop: 2 },
  starsRow: { flexDirection: 'row', gap: 2, marginTop: 2 },
  comment: { fontSize: FontSize.sm, color: Colors.text, marginTop: Spacing.sm, lineHeight: 20 },
  date: { fontSize: FontSize.xs, color: Colors.textMuted, marginTop: Spacing.xs },
  replyBox: {
    marginTop: Spacing.sm,
    backgroundColor: Colors.surfaceAlt,
    borderRadius: Radius.sm,
    padding: Spacing.sm,
  },
  replyLabel: { fontSize: FontSize.xs, fontWeight: '800', color: Colors.primary, marginBottom: 2 },
  replyText: { fontSize: FontSize.xs, color: Colors.text, lineHeight: 18 },
  replyForm: { marginTop: Spacing.sm, gap: Spacing.xs },
  replyInput: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    padding: Spacing.sm,
    fontSize: FontSize.sm,
    color: Colors.text,
    minHeight: 64,
    textAlignVertical: 'top',
  },
  replyBtn: { alignSelf: 'flex-end', paddingHorizontal: Spacing.lg },
});
