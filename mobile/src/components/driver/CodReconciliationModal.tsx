import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { FontSize, Radius, Spacing, useThemeColors } from '../../constants/theme';
import { useToast } from '../../contexts/ToastContext';
import { workerApi } from '../../services/workerApi';
import { CashReconciliation } from '../../types';
import {
  COD_PAYMENT_SERVICES,
  computeCodSelectedTotal,
  validateCodRemittance,
} from '../../utils/driverValidation';
import { getErrorMessage } from '../../utils/format';
import { BottomSheetModal } from '../BottomSheetModal';
import { ChipSelector } from '../ChipSelector';
import { Button, Input } from '../ui';

interface CodReconciliationModalProps {
  visible: boolean;
  records: CashReconciliation[];
  onClose: () => void;
  onRemitted: () => void;
}

export function CodReconciliationModal({
  visible,
  records,
  onClose,
  onRemitted,
}: CodReconciliationModalProps) {
  const theme = useThemeColors();
  const { showToast } = useToast();

  const pendingRecords = records.filter(
    (r) => String(r.status || 'PENDING').toUpperCase() === 'PENDING'
  );

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [paymentService, setPaymentService] = useState<string>('Telebirr');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setSelectedIds(
        records
          .filter((r) => String(r.status || 'PENDING').toUpperCase() === 'PENDING')
          .map((r) => r.id)
      );
      setPaymentService('Telebirr');
      setReferenceNumber('');
      setNotes('');
      setErrorMsg(null);
    }
  }, [visible, records]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const selectedTotal = computeCodSelectedTotal(pendingRecords, selectedIds);

  const handleSubmit = async () => {
    const err = validateCodRemittance({
      selectedIds,
      paymentService,
      referenceNumber,
    });
    if (err) {
      setErrorMsg(err);
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    try {
      await workerApi.submitReconciliation({
        reconciliationIds: selectedIds,
        paymentService,
        referenceNumber: referenceNumber.trim(),
        notes: notes.trim() || undefined,
      });
      showToast('Cash remittance submitted for clearance.', 'success');
      onRemitted();
      onClose();
    } catch (e) {
      setErrorMsg(getErrorMessage(e, 'Could not submit cash remittance.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <BottomSheetModal
      visible={visible}
      title="Remit Cash on Delivery (COD)"
      subtitle="Select collected orders and attach your deposit reference."
      onClose={onClose}
      footer={
        <View style={styles.footerRow}>
          <Button title="Cancel" variant="outline" onPress={onClose} style={{ flex: 1 }} />
          <Button
            title={submitting ? 'Submitting…' : 'Submit Remittance'}
            loading={submitting}
            disabled={submitting || selectedIds.length === 0}
            onPress={() => void handleSubmit()}
            style={{ flex: 1.5 }}
          />
        </View>
      }
    >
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

      <View style={{ gap: Spacing.xs }}>
        <Text style={[styles.label, { color: theme.text }]}>
          Pending COD Collections ({pendingRecords.length})
        </Text>
        {pendingRecords.length === 0 ? (
          <Text style={[styles.emptyHint, { color: theme.textMuted }]}>
            No pending COD collections found.
          </Text>
        ) : (
          <View style={styles.recList}>
            {pendingRecords.map((rec) => {
              const checked = selectedIds.includes(rec.id);
              const amt = Number(rec.amount ?? rec.total ?? rec.codCollected ?? 0);
              return (
                <TouchableOpacity
                  key={rec.id}
                  activeOpacity={0.8}
                  onPress={() => toggleSelect(rec.id)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked }}
                  style={[
                    styles.recRow,
                    {
                      backgroundColor: checked ? theme.primaryTint : theme.surfaceAlt,
                      borderColor: checked ? theme.primary : theme.border,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.checkBox,
                      {
                        borderColor: checked ? theme.primary : theme.borderStrong,
                        backgroundColor: checked ? theme.primary : 'transparent',
                      },
                    ]}
                  >
                    {checked ? (
                      <Ionicons name="checkmark" size={13} color={theme.primaryOnDarkText} />
                    ) : null}
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.recLabel, { color: theme.text }]} numberOfLines={1}>
                      {rec.notes || `Order #${String(rec.jobId || rec.id).slice(0, 8)}`}
                    </Text>
                    <Text style={[styles.recDate, { color: theme.textSecondary }]}>
                      {rec.createdAt ? new Date(rec.createdAt).toLocaleDateString() : 'Recent'}
                    </Text>
                  </View>
                  <Text style={[styles.recAmount, { color: theme.primary }]}>
                    ETB {amt.toLocaleString()}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        )}
      </View>

      <View
        style={[
          styles.totalBanner,
          { backgroundColor: theme.primaryTint, borderColor: theme.primary },
        ]}
      >
        <Text style={[styles.totalLabel, { color: theme.text }]}>Selected Total</Text>
        <Text style={[styles.totalVal, { color: theme.primary }]}>
          ETB {selectedTotal.toLocaleString()}
        </Text>
      </View>

      <View style={{ gap: Spacing.xs }}>
        <Text style={[styles.label, { color: theme.text }]}>Payment Service</Text>
        <ChipSelector
          options={COD_PAYMENT_SERVICES}
          value={paymentService}
          onChange={setPaymentService}
          disabled={submitting}
        />
      </View>

      <Input
        label="Transaction / Deposit Reference *"
        value={referenceNumber}
        onChangeText={setReferenceNumber}
        placeholder="e.g. TXN-9481023847"
        autoCapitalize="characters"
        icon="receipt-outline"
      />

      <Input
        label="Deposit Notes (Optional)"
        value={notes}
        onChangeText={setNotes}
        placeholder="e.g. Deposited at Bole branch"
      />
    </BottomSheetModal>
  );
}

const styles = StyleSheet.create({
  label: {
    fontSize: FontSize.sm,
    fontWeight: '600',
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    borderWidth: 1,
    borderRadius: Radius.lg,
    padding: Spacing.md,
  },
  errorText: {
    flex: 1,
    fontSize: FontSize.xs,
    fontWeight: '700',
  },
  emptyHint: {
    fontSize: FontSize.xs,
    paddingVertical: Spacing.sm,
  },
  recList: {
    gap: Spacing.xs,
  },
  recRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    borderWidth: 1,
    borderRadius: Radius.lg,
    padding: Spacing.md,
    minHeight: 48,
  },
  checkBox: {
    width: 20,
    height: 20,
    borderRadius: 5,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recLabel: {
    fontSize: FontSize.xs,
    fontWeight: '700',
  },
  recDate: {
    fontSize: 10,
    marginTop: 2,
  },
  recAmount: {
    fontSize: FontSize.sm,
    fontWeight: '800',
  },
  totalBanner: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: Radius.lg,
    padding: Spacing.md,
  },
  totalLabel: {
    fontSize: FontSize.sm,
    fontWeight: '700',
  },
  totalVal: {
    fontSize: FontSize.lg,
    fontWeight: '800',
  },
  footerRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
});
