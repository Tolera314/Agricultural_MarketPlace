import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { FontSize, Radius, Spacing, useThemeColors } from '../../constants/theme';
import { DeliveryJob } from '../../types';
import { BottomSheetModal } from '../BottomSheetModal';
import { Button } from '../ui';

interface PickupChecklistModalProps {
  visible: boolean;
  job: DeliveryJob | null;
  busy?: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

export function PickupChecklistModal({
  visible,
  job,
  busy = false,
  onClose,
  onConfirm,
}: PickupChecklistModalProps) {
  const theme = useThemeColors();
  const [checkProduce, setCheckProduce] = useState(true);
  const [checkQuantity, setCheckQuantity] = useState(true);
  const [checkPackaging, setCheckPackaging] = useState(true);

  useEffect(() => {
    if (visible) {
      setCheckProduce(true);
      setCheckQuantity(true);
      setCheckPackaging(true);
    }
  }, [visible]);

  const allChecked = checkProduce && checkQuantity && checkPackaging;
  const qtyText = job?.quantityKg != null ? ` (${job.quantityKg} kg)` : '';

  const checks: {
    key: string;
    label: string;
    checked: boolean;
    toggle: () => void;
  }[] = [
    {
      key: 'produce',
      label: `Produce matches order description (${job?.product || 'Agricultural Produce'})`,
      checked: checkProduce,
      toggle: () => setCheckProduce((v) => !v),
    },
    {
      key: 'qty',
      label: `Weight / quantity verified with farmer${qtyText}`,
      checked: checkQuantity,
      toggle: () => setCheckQuantity((v) => !v),
    },
    {
      key: 'pack',
      label: 'Crates / sacks are intact and secured for transit',
      checked: checkPackaging,
      toggle: () => setCheckPackaging((v) => !v),
    },
  ];

  return (
    <BottomSheetModal
      visible={visible}
      title="Pickup Handover Checklist"
      subtitle={job ? `${job.product || 'Order'} · Confirm collection with farmer` : undefined}
      onClose={onClose}
      footer={
        <View style={styles.footerRow}>
          <Button title="Cancel" variant="outline" onPress={onClose} style={{ flex: 1 }} />
          <Button
            title={busy ? 'Updating…' : 'Confirm Picked Up'}
            loading={busy}
            disabled={!allChecked || busy}
            onPress={onConfirm}
            style={{ flex: 1.5 }}
          />
        </View>
      }
    >
      <Text style={[styles.hint, { color: theme.textSecondary }]}>
        Inspect the shipment at the farm gate before confirming collection. All three checks are
        required:
      </Text>

      <View style={styles.list}>
        {checks.map((item) => (
          <TouchableOpacity
            key={item.key}
            activeOpacity={0.8}
            onPress={item.toggle}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: item.checked }}
            style={[
              styles.row,
              {
                backgroundColor: item.checked ? theme.primaryTint : theme.surfaceAlt,
                borderColor: item.checked ? theme.primary : theme.border,
              },
            ]}
          >
            <View
              style={[
                styles.box,
                {
                  borderColor: item.checked ? theme.primary : theme.borderStrong,
                  backgroundColor: item.checked ? theme.primary : 'transparent',
                },
              ]}
            >
              {item.checked ? (
                <Ionicons name="checkmark" size={14} color={theme.primaryOnDarkText} />
              ) : null}
            </View>
            <Text style={[styles.rowLabel, { color: theme.text }]}>{item.label}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </BottomSheetModal>
  );
}

const styles = StyleSheet.create({
  hint: {
    fontSize: FontSize.xs,
    lineHeight: 18,
  },
  list: {
    gap: Spacing.sm,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    borderWidth: 1,
    borderRadius: Radius.lg,
    padding: Spacing.md,
    minHeight: 48,
  },
  box: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowLabel: {
    flex: 1,
    fontSize: FontSize.sm,
    fontWeight: '600',
    lineHeight: 19,
  },
  footerRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
});
