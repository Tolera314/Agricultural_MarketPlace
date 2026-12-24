import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { FontSize, Radius, Spacing, useThemeColors } from '../constants/theme';
import {
  REPORT_REASON_OPTIONS,
  type ReportReasonCategory,
  type ReportTargetType,
  socialApi,
} from '../services/socialApi';
import { getErrorMessage } from '../utils/format';
import { BottomSheetModal } from './BottomSheetModal';
import { Button } from './ui';

export interface ReportModalTarget {
  targetType: ReportTargetType;
  targetId: string;
  targetLabel?: string;
  relatedOrderId?: string;
}

export function ReportModal({
  visible,
  target,
  onClose,
  onSubmitted,
}: {
  visible: boolean;
  target: ReportModalTarget | null;
  onClose: () => void;
  onSubmitted?: () => void;
}) {
  const theme = useThemeColors();
  const [reasonCategory, setReasonCategory] = useState<ReportReasonCategory | null>(null);
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setReasonCategory(null);
      setDescription('');
      setError(null);
    }
  }, [visible, target?.targetId, target?.targetType]);

  if (!target) return null;

  const titleByType: Record<ReportTargetType, string> = {
    FARMER: 'Report Farmer',
    DELIVERY_WORKER: 'Report Delivery Worker',
    POST: 'Report Farm Post',
    COMMENT: 'Report Comment',
  };

  const submit = async () => {
    if (!reasonCategory) {
      setError('Select a reporting reason.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await socialApi.submitReport({
        targetType: target.targetType,
        targetId: target.targetId,
        reasonCategory,
        description: description.trim() || null,
        relatedOrderId: target.relatedOrderId,
      });
      onSubmitted?.();
      onClose();
    } catch (e: unknown) {
      setError(getErrorMessage(e, 'Could not submit report.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <BottomSheetModal
      visible={visible}
      title={titleByType[target.targetType]}
      subtitle={target.targetLabel}
      onClose={onClose}
      footer={
        <View style={styles.footerRow}>
          <Button title="Cancel" variant="outline" onPress={onClose} disabled={busy} style={{ flex: 1 }} />
          <Button
            title="Submit Report"
            variant="danger"
            loading={busy}
            disabled={!reasonCategory || busy}
            onPress={() => void submit()}
            style={{ flex: 1 }}
          />
        </View>
      }
    >
      <View style={[styles.noticeBox, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}>
        <Ionicons name="shield-checkmark-outline" size={16} color={theme.primary} />
        <Text style={[styles.noticeText, { color: theme.textSecondary }]}>
          Reports are confidential and reviewed by the AgriMarket moderation team.
        </Text>
      </View>

      <Text style={[styles.label, { color: theme.text }]}>Reason *</Text>
      <View style={styles.reasonsList}>
        {REPORT_REASON_OPTIONS.map((opt) => {
          const active = reasonCategory === opt.value;
          return (
            <TouchableOpacity
              key={opt.value}
              activeOpacity={0.8}
              disabled={busy}
              onPress={() => setReasonCategory(opt.value)}
              style={[
                styles.reasonCard,
                {
                  backgroundColor: active ? theme.primaryTint : theme.surface,
                  borderColor: active ? theme.primary : theme.border,
                },
              ]}
            >
              <Ionicons
                name={active ? 'radio-button-on' : 'radio-button-off'}
                size={18}
                color={active ? theme.primary : theme.textMuted}
              />
              <View style={{ flex: 1 }}>
                <Text style={[styles.reasonTitle, { color: theme.text }]}>{opt.label}</Text>
                <Text style={[styles.reasonDesc, { color: theme.textSecondary }]}>
                  {opt.description}
                </Text>
              </View>
            </TouchableOpacity>
          );
        })}
      </View>

      <View>
        <Text style={[styles.label, { color: theme.text }]}>Additional Details (optional)</Text>
        <TextInput
          value={description}
          onChangeText={setDescription}
          editable={!busy}
          maxLength={1000}
          multiline
          placeholder="Describe what happened so moderators can act quickly…"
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
        <Text style={[styles.counter, { color: theme.textMuted }]}>{description.length}/1000</Text>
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
  noticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.md,
    borderRadius: Radius.lg,
    borderWidth: 1,
  },
  noticeText: { flex: 1, fontSize: FontSize.xs, lineHeight: 17 },
  label: { fontSize: FontSize.xs, fontWeight: '700' },
  reasonsList: { gap: Spacing.xs },
  reasonCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.sm,
    padding: Spacing.md,
    borderRadius: Radius.lg,
    borderWidth: 1,
  },
  reasonTitle: { fontSize: FontSize.sm, fontWeight: '700' },
  reasonDesc: { fontSize: FontSize.xs, marginTop: 2, lineHeight: 16 },
  textArea: {
    marginTop: 6,
    borderWidth: 1,
    borderRadius: Radius.lg,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.md,
    minHeight: 86,
    textAlignVertical: 'top',
    fontSize: FontSize.sm,
  },
  counter: { fontSize: 10, textAlign: 'right', marginTop: 4 },
  errorBox: { padding: Spacing.md, borderRadius: Radius.md },
  errorText: { fontSize: FontSize.xs, fontWeight: '700' },
  footerRow: { flexDirection: 'row', gap: Spacing.sm },
});
