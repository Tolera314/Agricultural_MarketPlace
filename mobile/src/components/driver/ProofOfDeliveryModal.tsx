import React, { useEffect, useState } from 'react';
import { Linking, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import * as Location from 'expo-location';
import { Ionicons } from '@expo/vector-icons';
import { FontSize, Radius, Spacing, useThemeColors } from '../../constants/theme';
import { useToast } from '../../contexts/ToastContext';
import { locationApi } from '../../services/locationApi';
import { DeliveryStatusUpdateExtra, workerApi } from '../../services/workerApi';
import { fetchSupportConfig, type SupportConfig } from '../../services/publicConfigApi';
import { DeliveryJob } from '../../types';
import { formatOtpErrorGuidance, validatePodSubmission } from '../../utils/driverValidation';
import { getErrorMessage, unwrapResponse } from '../../utils/format';
import { BottomSheetModal } from '../BottomSheetModal';
import { ImagePickerField, SelectedMediaAsset } from '../ImagePickerField';
import { Button, Input } from '../ui';

interface ProofOfDeliveryModalProps {
  visible: boolean;
  job: DeliveryJob | null;
  onClose: () => void;
  onCompleted: () => void;
}

export function ProofOfDeliveryModal({
  visible,
  job,
  onClose,
  onCompleted,
}: ProofOfDeliveryModalProps) {
  const theme = useThemeColors();
  const { showToast } = useToast();

  const [otpCode, setOtpCode] = useState('');
  const [notes, setNotes] = useState('');
  const [cashConfirmed, setCashConfirmed] = useState(false);
  const [proofPhotoUrl, setProofPhotoUrl] = useState<string | null>(null);
  const [supportConfig, setSupportConfig] = useState<SupportConfig | null>(null);

  useEffect(() => {
    if (!visible) return;
    void fetchSupportConfig().then(setSupportConfig);
  }, [visible]);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [otpLockedOut, setOtpLockedOut] = useState(false);

  const isCod = job?.paymentMethod === 'CASH_ON_DELIVERY';
  const codTotal = Number(job?.codAmount ?? job?.totalAmount ?? 0);
  const buyerName = job?.buyerName || job?.recipientName || job?.customerName || 'Buyer';

  useEffect(() => {
    if (visible) {
      setOtpCode('');
      setNotes('');
      setCashConfirmed(false);
      setProofPhotoUrl(null);
      setErrorMsg(null);
      setOtpLockedOut(false);
    }
  }, [visible, job?.id]);

  const handlePickPhoto = async (asset: SelectedMediaAsset) => {
    if (!job?.id) return;
    setUploadingPhoto(true);
    setErrorMsg(null);
    try {
      const res = await workerApi.uploadProof(
        job.id,
        asset.uri,
        asset.name,
        asset.type,
        otpCode.trim() || undefined
      );
      const payload = unwrapResponse<{ secureUrl?: string; url?: string }>(res);
      const uploadedUrl = payload?.secureUrl || payload?.url || null;
      if (!uploadedUrl) {
        throw new Error('Server did not return uploaded proof URL.');
      }
      setProofPhotoUrl(uploadedUrl);
      showToast('Delivery proof photo uploaded.', 'success');
    } catch (e) {
      setErrorMsg(getErrorMessage(e, 'Could not upload delivery proof photo.'));
    } finally {
      setUploadingPhoto(false);
    }
  };

  const captureCoords = async (): Promise<{ latitude?: number; longitude?: number }> => {
    try {
      const perm = await Location.getForegroundPermissionsAsync();
      if (perm.status !== 'granted') return {};
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      return { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
    } catch {
      return {};
    }
  };

  const handleSubmit = async () => {
    if (!job?.id) return;
    const validationErr = validatePodSubmission({
      otpCode,
      proofPhotoUrl,
      notes,
      isCod,
      cashConfirmed,
      totalAmount: codTotal,
      buyerName,
    });
    if (validationErr) {
      setErrorMsg(validationErr);
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    try {
      const coords = await captureCoords();
      const extra: DeliveryStatusUpdateExtra = {
        ...coords,
        proofOfDeliveryCode: otpCode.trim() || undefined,
        proofOfDeliveryUrl: proofPhotoUrl || undefined,
        notes: notes.trim() || `Verified delivery handover to ${buyerName}.`,
      };
      await workerApi.updateDeliveryStatus(job.id, 'DELIVERED', extra);
      await locationApi
        .stopDeliveryTracking(
          job.id,
          coords.latitude !== undefined && coords.longitude !== undefined
            ? { latitude: coords.latitude, longitude: coords.longitude }
            : undefined
        )
        .catch(() => {});
      showToast('Delivery verified and marked delivered.', 'success');
      onCompleted();
      onClose();
    } catch (e) {
      const errObj = e as { status?: number };
      const guidance = formatOtpErrorGuidance(
        errObj?.status,
        getErrorMessage(e, 'Could not complete delivery.')
      );
      setErrorMsg(`${guidance.title}: ${guidance.message}`);
      setOtpLockedOut(guidance.lockedOut);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <BottomSheetModal
      visible={visible}
      title="Confirm Proof of Delivery"
      subtitle={
        job
          ? `Order #${String(job.orderId || job.id).slice(0, 8)} · ${buyerName}`
          : undefined
      }
      onClose={onClose}
      footer={
        <View style={styles.footerRow}>
          <Button title="Cancel" variant="outline" onPress={onClose} style={{ flex: 1 }} />
          <Button
            title={submitting ? 'Verifying…' : 'Complete Delivery'}
            loading={submitting}
            disabled={submitting || uploadingPhoto || otpLockedOut}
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
          <View style={{ flex: 1, gap: 6 }}>
            <Text style={[styles.errorText, { color: theme.danger }]}>{errorMsg}</Text>
            {otpLockedOut ? (
              <TouchableOpacity
                onPress={() => {
                  const telTarget = supportConfig?.supportContact || supportConfig?.dispatchHotlineShort;
                  if (telTarget) {
                    void Linking.openURL(`tel:${telTarget.replace(/\s+/g, '')}`);
                  } else {
                    showToast(
                      supportConfig?.supportEmail
                        ? `Contact support at ${supportConfig.supportEmail}`
                        : 'Open Support & Incidents from your Driver Profile.',
                      'info'
                    );
                  }
                }}
                style={[styles.supportBtn, { backgroundColor: theme.danger }]}
              >
                <Ionicons name="call" size={13} color="#FFFFFF" />
                <Text style={styles.supportBtnText}>
                  {supportConfig?.dispatchHotlineShort
                    ? `Call Dispatch Support (${supportConfig.dispatchHotlineShort})`
                    : supportConfig?.supportContact
                      ? `Call Support (${supportConfig.supportContact})`
                      : 'Contact Dispatch Support'}
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>
        </View>
      ) : null}

      {isCod ? (
        <View
          style={[
            styles.codBox,
            { backgroundColor: theme.warningBg, borderColor: theme.warning },
          ]}
        >
          <View style={styles.codHead}>
            <Ionicons name="cash-outline" size={17} color={theme.warning} />
            <Text style={[styles.codTitle, { color: theme.warning }]}>
              Cash on Delivery Collection Required
            </Text>
          </View>
          <Text style={[styles.codDesc, { color: theme.text }]}>
            Collect exact cash payment from {buyerName}:{' '}
            <Text style={{ fontWeight: '800' }}>ETB {codTotal.toLocaleString()}</Text>
          </Text>
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => setCashConfirmed((v) => !v)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: cashConfirmed }}
            style={styles.codCheckRow}
          >
            <View
              style={[
                styles.checkBox,
                {
                  borderColor: cashConfirmed ? theme.primary : theme.warning,
                  backgroundColor: cashConfirmed ? theme.primary : theme.surface,
                },
              ]}
            >
              {cashConfirmed ? (
                <Ionicons name="checkmark" size={13} color={theme.primaryOnDarkText} />
              ) : null}
            </View>
            <Text style={[styles.codCheckLabel, { color: theme.text }]}>
              I have collected ETB {codTotal.toLocaleString()} in cash in person
            </Text>
          </TouchableOpacity>
        </View>
      ) : null}

      <Input
        label="Buyer Verification OTP (6 digits)"
        value={otpCode}
        onChangeText={setOtpCode}
        placeholder="Ask buyer for their 6-digit OTP code"
        keyboardType="number-pad"
        maxLength={8}
        icon="key-outline"
      />

      <ImagePickerField
        label="Delivery Proof Photo (Camera or Gallery)"
        valueUri={proofPhotoUrl}
        busy={uploadingPhoto}
        allowCamera
        onPicked={(asset) => void handlePickPhoto(asset)}
        onCleared={() => setProofPhotoUrl(null)}
      />

      <Input
        label="Handover Remarks (Optional)"
        value={notes}
        onChangeText={setNotes}
        placeholder="Handed directly to buyer; produce weight and crates intact."
        multiline
        numberOfLines={3}
        style={{ minHeight: 72, textAlignVertical: 'top' }}
      />
    </BottomSheetModal>
  );
}

const styles = StyleSheet.create({
  errorBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.sm,
    borderWidth: 1,
    borderRadius: Radius.lg,
    padding: Spacing.md,
  },
  errorText: {
    fontSize: FontSize.xs,
    fontWeight: '700',
    lineHeight: 17,
  },
  supportBtn: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: Radius.full,
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
  },
  supportBtnText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
  },
  codBox: {
    borderWidth: 1,
    borderRadius: Radius.lg,
    padding: Spacing.md,
    gap: Spacing.xs,
  },
  codHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  codTitle: {
    fontSize: FontSize.xs,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  codDesc: {
    fontSize: FontSize.xs,
    lineHeight: 18,
  },
  codCheckRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingTop: Spacing.xs,
    minHeight: 36,
  },
  checkBox: {
    width: 20,
    height: 20,
    borderRadius: 5,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  codCheckLabel: {
    flex: 1,
    fontSize: FontSize.xs,
    fontWeight: '700',
  },
  footerRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
});
