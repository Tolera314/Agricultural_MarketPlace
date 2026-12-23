import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { FontSize, Radius, Spacing, useThemeColors } from '../../constants/theme';
import { useToast } from '../../contexts/ToastContext';
import { FarmerPostItem, socialApi } from '../../services/socialApi';
import { ActivityCategory } from '../../types';
import {
  FARMER_ACTIVITY_CATEGORIES,
  validatePostComposer,
} from '../../utils/farmerValidation';
import { getErrorMessage, unwrapResponse } from '../../utils/format';
import { ChipSelector } from '../ChipSelector';
import { ImagePickerField, SelectedMediaAsset } from '../ImagePickerField';
import { Button, Card, Input } from '../ui';

const CONTENT_MODES = [
  { value: 'TEXT', label: 'Text Update' },
  { value: 'IMAGE', label: 'Photo Update' },
] as const;

interface FarmerPostComposerProps {
  isVerified: boolean;
  verificationStatus?: string;
  onPostPublished: (post: FarmerPostItem) => void;
}

export function FarmerPostComposer({
  isVerified,
  verificationStatus = 'PENDING',
  onPostPublished,
}: FarmerPostComposerProps) {
  const theme = useThemeColors();
  const router = useRouter();
  const { showToast } = useToast();

  const [contentType, setContentType] = useState<'TEXT' | 'IMAGE'>('TEXT');
  const [category, setCategory] = useState<ActivityCategory>('HARVESTING');
  const [textContent, setTextContent] = useState('');
  const [pickedAsset, setPickedAsset] = useState<SelectedMediaAsset | null>(null);
  const [stage, setStage] = useState<'idle' | 'uploading' | 'publishing'>('idle');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isVerified) {
    return (
      <Card
        style={[
          styles.lockedCard,
          { backgroundColor: theme.warningBg, borderColor: theme.warning },
        ]}
      >
        <View style={styles.lockedHead}>
          <Ionicons name="lock-closed" size={18} color={theme.warning} />
          <Text style={[styles.lockedTitle, { color: theme.text }]}>
            Farm Verification Required to Publish Updates
          </Text>
        </View>
        <Text style={[styles.lockedSub, { color: theme.textSecondary }]}>
          Your verification status is {String(verificationStatus).replace(/_/g, ' ')}. Once
          verified, your harvest updates appear on your public farm profile.
        </Text>
        <Button
          title="Check Verification Status"
          variant="secondary"
          onPress={() => router.push('/(onboarding)/verification-status')}
          style={{ marginTop: Spacing.sm }}
        />
      </Card>
    );
  }

  const handlePublish = async () => {
    const err = validatePostComposer({
      contentType,
      textContent,
      hasImage: Boolean(pickedAsset),
    });
    if (err) {
      setErrorMsg(err);
      return;
    }

    setErrorMsg(null);
    try {
      let imageUrl: string | undefined;
      let imagePublicId: string | undefined;

      if (contentType === 'IMAGE' && pickedAsset) {
        setStage('uploading');
        const upRes = await socialApi.uploadPostImage(pickedAsset);
        const upData = unwrapResponse<{
          imageUrl?: string;
          secureUrl?: string;
          imagePublicId?: string;
          publicId?: string;
        }>(upRes);
        imageUrl = upData?.imageUrl || upData?.secureUrl;
        imagePublicId = upData?.imagePublicId || upData?.publicId;
        if (!imageUrl) throw new Error('Uploaded image URL missing from response.');
      }

      setStage('publishing');
      const res = await socialApi.createPost({
        contentType,
        activityCategory: category,
        textContent: textContent.trim() || undefined,
        ...(imageUrl ? { imageUrl, imagePublicId } : {}),
      });
      const created = unwrapResponse<FarmerPostItem>(res);
      setTextContent('');
      setPickedAsset(null);
      setContentType('TEXT');
      showToast('Farm update published!', 'success');
      if (created) onPostPublished(created);
    } catch (e) {
      setErrorMsg(getErrorMessage(e, 'Could not publish farm update.'));
    } finally {
      setStage('idle');
    }
  };

  const busy = stage !== 'idle';
  const submitLabel =
    stage === 'uploading'
      ? 'Uploading photo…'
      : stage === 'publishing'
      ? 'Publishing…'
      : 'Publish Update';

  return (
    <Card style={styles.card}>
      <Text style={[styles.title, { color: theme.text }]}>Share Farm Activity</Text>
      <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
        Show buyers live harvesting, planting, and fresh crop readiness.
      </Text>

      <ChipSelector
        options={CONTENT_MODES}
        value={contentType}
        onChange={(next) => {
          setContentType(next);
          setErrorMsg(null);
        }}
        horizontal
        disabled={busy}
      />

      <View style={{ gap: Spacing.xs }}>
        <Text style={[styles.fieldLabel, { color: theme.text }]}>Activity Stage</Text>
        <ChipSelector
          options={FARMER_ACTIVITY_CATEGORIES}
          value={category}
          onChange={setCategory}
          horizontal
          disabled={busy}
        />
      </View>

      <View>
        <Input
          label={contentType === 'IMAGE' ? 'Caption (Optional)' : 'Update Message *'}
          value={textContent}
          onChangeText={setTextContent}
          placeholder="e.g. Freshly harvested Grade A tomatoes packed this morning in Ziway…"
          multiline
          numberOfLines={3}
          maxLength={1500}
          style={{ minHeight: 84, textAlignVertical: 'top', marginBottom: 4 }}
        />
        <Text style={[styles.counter, { color: theme.textMuted }]}>
          {textContent.length} / 1500
        </Text>
      </View>

      {contentType === 'IMAGE' ? (
        <ImagePickerField
          label="Farm Activity Photo *"
          valueUri={pickedAsset?.uri || null}
          busy={stage === 'uploading'}
          allowCamera
          onPicked={(asset) => {
            setPickedAsset(asset);
            setErrorMsg(null);
          }}
          onCleared={() => setPickedAsset(null)}
        />
      ) : null}

      {errorMsg ? (
        <View
          style={[
            styles.errorBox,
            { backgroundColor: theme.dangerBg, borderColor: theme.danger },
          ]}
        >
          <Ionicons name="alert-circle" size={16} color={theme.danger} />
          <Text style={[styles.errorText, { color: theme.danger }]}>{errorMsg}</Text>
        </View>
      ) : null}

      <Button
        title={submitLabel}
        loading={busy}
        disabled={busy}
        icon="send-outline"
        onPress={() => void handlePublish()}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: Spacing.sm },
  lockedCard: { gap: Spacing.xs },
  lockedHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  lockedTitle: { flex: 1, fontSize: FontSize.sm, fontWeight: '800' },
  lockedSub: { fontSize: FontSize.xs, lineHeight: 18 },
  title: { fontSize: FontSize.md, fontWeight: '800' },
  subtitle: { fontSize: FontSize.xs },
  fieldLabel: { fontSize: FontSize.sm, fontWeight: '600' },
  counter: { fontSize: 10, textAlign: 'right', fontWeight: '600' },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    borderWidth: 1,
    borderRadius: Radius.lg,
    padding: Spacing.sm,
  },
  errorText: { flex: 1, fontSize: FontSize.xs, fontWeight: '700' },
});
