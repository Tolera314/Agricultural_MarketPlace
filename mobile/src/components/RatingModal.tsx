import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors, FontSize, Radius, Spacing, useThemeColors } from '../constants/theme';
import { socialApi } from '../services/socialApi';
import { getErrorMessage } from '../utils/format';
import { BottomSheetModal } from './BottomSheetModal';
import { Button } from './ui';

export interface RatingModalTarget {
  orderId: string;
  targetUserId: string;
  targetRole: 'FARMER' | 'DELIVERY_WORKER';
  targetName: string;
  listingId?: string | null;
  existingRating?: { id: string; rating: number; comment?: string | null } | null;
}

export function RatingModal({
  visible,
  target,
  onClose,
  onSubmitted,
}: {
  visible: boolean;
  target: RatingModalTarget | null;
  onClose: () => void;
  onSubmitted?: () => void;
}) {
  const theme = useThemeColors();
  const [stars, setStars] = useState(5);
  const [review, setReview] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (visible && target) {
      setStars(target.existingRating?.rating ?? 5);
      setReview(target.existingRating?.comment ?? '');
      setError(null);
    }
  }, [visible, target]);

  if (!target) return null;

  const isEdit = Boolean(target.existingRating?.id);
  const roleLabel = target.targetRole === 'DELIVERY_WORKER' ? 'Driver' : 'Farmer';

  const submit = async () => {
    if (stars < 1 || stars > 5) {
      setError('Select between 1 and 5 stars.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const cleanedReview = review.trim() || null;
      if (isEdit && target.existingRating?.id) {
        await socialApi.updateMyRating(target.existingRating.id, {
          rating: stars,
          review: cleanedReview,
        });
      } else if (target.targetRole === 'FARMER') {
        await socialApi.submitFarmerRating({
          orderId: target.orderId,
          targetUserId: target.targetUserId,
          rating: stars,
          review: cleanedReview,
          listingId: target.listingId ?? null,
        });
      } else {
        await socialApi.submitDeliveryWorkerRating({
          orderId: target.orderId,
          targetUserId: target.targetUserId,
          rating: stars,
          review: cleanedReview,
        });
      }
      onSubmitted?.();
      onClose();
    } catch (e: unknown) {
      setError(getErrorMessage(e, `Could not submit ${roleLabel.toLowerCase()} rating.`));
    } finally {
      setBusy(false);
    }
  };

  return (
    <BottomSheetModal
      visible={visible}
      title={isEdit ? `Edit ${roleLabel} Rating` : `Rate ${roleLabel}`}
      subtitle={target.targetName}
      onClose={onClose}
      footer={
        <View style={styles.footerRow}>
          <Button title="Cancel" variant="outline" onPress={onClose} disabled={busy} style={{ flex: 1 }} />
          <Button
            title={isEdit ? 'Save Rating' : 'Submit Rating'}
            loading={busy}
            onPress={() => void submit()}
            style={{ flex: 1 }}
          />
        </View>
      }
    >
      <View>
        <Text style={[styles.prompt, { color: theme.text }]}>
          {target.targetRole === 'DELIVERY_WORKER'
            ? 'How was your delivery experience?'
            : 'How was the produce quality and freshness?'}
        </Text>
        <View style={styles.starsRow}>
          {[1, 2, 3, 4, 5].map((value) => {
            const active = stars >= value;
            return (
              <TouchableOpacity
                key={value}
                onPress={() => setStars(value)}
                disabled={busy}
                accessibilityLabel={`Rate ${value} stars`}
                style={styles.starBtn}
              >
                <Ionicons
                  name={active ? 'star' : 'star-outline'}
                  size={34}
                  color={active ? Colors.gold : theme.textMuted}
                />
              </TouchableOpacity>
            );
          })}
          <Text style={[styles.scoreBadge, { color: theme.text }]}>{stars} / 5</Text>
        </View>
      </View>

      <View>
        <Text style={[styles.label, { color: theme.text }]}>Written Review (optional)</Text>
        <TextInput
          value={review}
          onChangeText={setReview}
          editable={!busy}
          maxLength={1500}
          multiline
          placeholder={
            target.targetRole === 'DELIVERY_WORKER'
              ? 'Share punctuality, care with produce, or communication…'
              : 'Share freshness, weight accuracy, or packaging quality…'
          }
          placeholderTextColor={theme.textMuted}
          style={[
            styles.textArea,
            {
              backgroundColor: theme.surfaceAlt,
              borderColor: theme.border,
              color: theme.text,
            },
          ]}
        />
        <Text style={[styles.counter, { color: theme.textMuted }]}>{review.length}/1500</Text>
      </View>

      {error ? (
        <View style={[styles.errorBox, { backgroundColor: theme.dangerBg }]}>
          <Text style={[styles.errorText, { color: theme.danger }]}>{error}</Text>
        </View>
      ) : null}
    </BottomSheetModal>
  );
}

const styles = StyleSheet.create({
  prompt: { fontSize: FontSize.sm, fontWeight: '700', marginBottom: Spacing.sm },
  starsRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
  starBtn: { padding: 4 },
  scoreBadge: { marginLeft: Spacing.sm, fontSize: FontSize.md, fontWeight: '800' },
  label: { fontSize: FontSize.xs, fontWeight: '700', marginBottom: 6 },
  textArea: {
    borderWidth: 1,
    borderRadius: Radius.lg,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.md,
    minHeight: 92,
    textAlignVertical: 'top',
    fontSize: FontSize.sm,
  },
  counter: { fontSize: 10, textAlign: 'right', marginTop: 4 },
  errorBox: { padding: Spacing.md, borderRadius: Radius.md },
  errorText: { fontSize: FontSize.xs, fontWeight: '700' },
  footerRow: { flexDirection: 'row', gap: Spacing.sm },
});
