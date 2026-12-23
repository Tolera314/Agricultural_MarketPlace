import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { FontSize, Radius, Spacing, useThemeColors } from '../../constants/theme';
import { useToast } from '../../contexts/ToastContext';
import { logisticsApi } from '../../services/logisticsApi';
import { IntercityShipmentPickup } from '../../types';
import {
  CARGO_CONDITION_OPTIONS,
  validateGateHandover,
} from '../../utils/farmerValidation';
import { getErrorMessage, unwrapResponse } from '../../utils/format';
import { BottomSheetModal } from '../BottomSheetModal';
import { ChipSelector } from '../ChipSelector';
import { ImagePickerField, SelectedMediaAsset } from '../ImagePickerField';
import { Button, Input } from '../ui';

interface GateHandoverModalProps {
  visible: boolean;
  pickup: IntercityShipmentPickup | null;
  onClose: () => void;
  onConfirmed: () => void;
}

export function GateHandoverModal({
  visible,
  pickup,
  onClose,
  onConfirmed,
}: GateHandoverModalProps) {
  const theme = useThemeColors();
  const { showToast } = useToast();

  const [weightKg, setWeightKg] = useState('');
  const [packageCount, setPackageCount] = useState('');
  const [cargoCondition, setCargoCondition] = useState<string>('PRIME_HARVEST');
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [notes, setNotes] = useState('');
  const [farmerConfirmed, setFarmerConfirmed] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (visible && pickup) {
      const qty = Number(pickup.collectedQuantityKg || 100);
      setWeightKg(String(qty));
      setPackageCount(String(pickup.packageCount || Math.max(1, Math.ceil(qty / 50))));
      setCargoCondition(pickup.cargoCondition || 'PRIME_HARVEST');
      setPhotoUrl(pickup.photoEvidenceUrl || null);
      setNotes('');
      setFarmerConfirmed(false);
      setErrorMsg(null);
    }
  }, [visible, pickup]);

  const handlePickPhoto = async (asset: SelectedMediaAsset) => {
    setUploadingPhoto(true);
    setErrorMsg(null);
    try {
      const res = await logisticsApi.uploadMedia(asset, 'pickup_handover');
      const payload = unwrapResponse<{ secureUrl?: string; url?: string }>(res);
      const uploaded = payload?.secureUrl || payload?.url || null;
      if (!uploaded) throw new Error('Server did not return uploaded image URL.');
      setPhotoUrl(uploaded);
      showToast('Gate loading photo uploaded.', 'success');
    } catch (e) {
      setErrorMsg(getErrorMessage(e, 'Could not upload gate loading photo.'));
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSubmit = async () => {
    if (!pickup) return;
    const shipmentId = pickup.shipmentId || pickup.shipment?.id;
    if (!shipmentId) {
      setErrorMsg('Shipment identifier missing on pickup record.');
      return;
    }

    const validationErr = validateGateHandover({
      collectedQuantityKg: weightKg,
      packageCount,
      farmerConfirmed,
    });
    if (validationErr) {
      setErrorMsg(validationErr);
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    try {
      await logisticsApi.confirmPickup(shipmentId, pickup.id, {
        collectedQuantityKg: Number(weightKg),
        packageCount: Number(packageCount),
        cargoCondition,
        ...(photoUrl ? { photoEvidenceUrl: photoUrl } : {}),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
        farmerConfirmed: true,
      });
      showToast('Gate handover confirmed with carrier!', 'success');
      onConfirmed();
      onClose();
    } catch (e) {
      setErrorMsg(getErrorMessage(e, 'Failed to confirm gate handover.'));
    } finally {
      setSubmitting(false);
    }
  };

  const workerName = pickup?.shipment?.worker?.fullName || 'Assigned Carrier';
  const truckPlate =
    pickup?.shipment?.worker?.deliveryProfile?.vehiclePlate || 'Commercial Truck';

  return (
    <BottomSheetModal
      visible={visible && Boolean(pickup)}
      title={`Gate Handover #${pickup?.shipment?.trackingNumber || ''}`}
      subtitle={`Stop #${pickup?.pickupSequence ?? 1} · ${truckPlate} (${workerName})`}
      onClose={onClose}
      footer={
        <View style={styles.footerRow}>
          <Button title="Cancel" variant="outline" onPress={onClose} style={{ flex: 1 }} />
          <Button
            title={submitting ? 'Confirming…' : 'Confirm Gate Handover'}
            loading={submitting}
            disabled={submitting || uploadingPhoto || !farmerConfirmed}
            onPress={() => void handleSubmit()}
            style={{ flex: 1.6 }}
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

      <Input
        label="Actual Net Weight Loaded (kg) *"
        value={weightKg}
        onChangeText={setWeightKg}
        keyboardType="decimal-pad"
        placeholder="e.g. 500"
        icon="scale-outline"
      />

      <Input
        label="Package / Crate Count *"
        value={packageCount}
        onChangeText={setPackageCount}
        keyboardType="number-pad"
        placeholder="e.g. 10"
        icon="cube-outline"
      />

      <View style={{ gap: Spacing.xs }}>
        <Text style={[styles.label, { color: theme.text }]}>Cargo Condition</Text>
        <ChipSelector
          options={CARGO_CONDITION_OPTIONS}
          value={cargoCondition}
          onChange={setCargoCondition}
          horizontal
          disabled={submitting}
        />
      </View>

      <ImagePickerField
        label="Gate Scale / Loading Proof Photo (Optional)"
        valueUri={photoUrl}
        busy={uploadingPhoto}
        allowCamera
        onPicked={(asset) => void handlePickPhoto(asset)}
        onCleared={() => setPhotoUrl(null)}
      />

      <Input
        label="Gate Clearance Seal / Notes (Optional)"
        value={notes}
        onChangeText={setNotes}
        placeholder="e.g. Seal #ET-9948, crates weighed and stacked cleanly"
      />

      <TouchableOpacity
        activeOpacity={0.85}
        onPress={() => setFarmerConfirmed((v) => !v)}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: farmerConfirmed }}
        style={[
          styles.confirmCard,
          {
            backgroundColor: farmerConfirmed ? theme.primaryTint : theme.warningBg,
            borderColor: farmerConfirmed ? theme.primary : theme.warning,
          },
        ]}
      >
        <View
          style={[
            styles.checkbox,
            {
              borderColor: farmerConfirmed ? theme.primary : theme.warning,
              backgroundColor: farmerConfirmed ? theme.primary : theme.surface,
            },
          ]}
        >
          {farmerConfirmed ? (
            <Ionicons name="checkmark" size={14} color={theme.primaryOnDarkText} />
          ) : null}
        </View>
        <Text style={[styles.confirmText, { color: theme.text }]}>
          I confirm {weightKg || '0'} kg ({packageCount || '0'} package(s)) of harvest were weighed
          and handed over to {workerName}.
        </Text>
      </TouchableOpacity>
    </BottomSheetModal>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: FontSize.sm, fontWeight: '600' },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    borderWidth: 1,
    borderRadius: Radius.lg,
    padding: Spacing.md,
  },
  errorText: { flex: 1, fontSize: FontSize.xs, fontWeight: '700' },
  confirmCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    borderWidth: 1,
    borderRadius: Radius.lg,
    padding: Spacing.md,
    minHeight: 52,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmText: { flex: 1, fontSize: FontSize.xs, fontWeight: '700', lineHeight: 18 },
  footerRow: { flexDirection: 'row', gap: Spacing.sm },
});
