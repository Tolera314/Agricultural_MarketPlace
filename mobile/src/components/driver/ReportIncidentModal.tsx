import React, { useEffect, useState } from 'react';
import { Alert, StyleSheet, Switch, Text, View } from 'react-native';
import * as Location from 'expo-location';
import { Ionicons } from '@expo/vector-icons';
import { FontSize, Radius, Spacing, useThemeColors } from '../../constants/theme';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { workerApi } from '../../services/workerApi';
import { WorkerIncidentReasonCode } from '../../types';
import { WORKER_INCIDENT_REASONS } from '../../utils/driverValidation';
import { getErrorMessage, unwrapResponse } from '../../utils/format';
import { executeOrQueueOffline } from '../../utils/offlineDispatch';
import { BottomSheetModal } from '../BottomSheetModal';
import { ChipSelector } from '../ChipSelector';
import { ImagePickerField, SelectedMediaAsset } from '../ImagePickerField';
import { Button, Input } from '../ui';

interface ReportIncidentModalProps {
  visible: boolean;
  jobId: string | null;
  orderId?: string | null;
  onClose: () => void;
  onReported: () => void;
}

export function ReportIncidentModal({
  visible,
  jobId,
  orderId,
  onClose,
  onReported,
}: ReportIncidentModalProps) {
  const theme = useThemeColors();
  const { user } = useAuth();
  const { showToast } = useToast();

  const [reasonCode, setReasonCode] = useState<WorkerIncidentReasonCode>('FARMER_UNAVAILABLE');
  const [description, setDescription] = useState('');
  const [evidenceUrl, setEvidenceUrl] = useState<string | null>(null);
  const [terminateJob, setTerminateJob] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setReasonCode('FARMER_UNAVAILABLE');
      setDescription('');
      setEvidenceUrl(null);
      setTerminateJob(false);
      setErrorMsg(null);
    }
  }, [visible, jobId]);

  const handlePickEvidence = async (asset: SelectedMediaAsset) => {
    if (!jobId) return;
    setUploadingPhoto(true);
    setErrorMsg(null);
    try {
      const res = await workerApi.uploadProof(jobId, asset.uri, asset.name, asset.type);
      const payload = unwrapResponse<{ secureUrl?: string; url?: string }>(res);
      const uploadedUrl = payload?.secureUrl || payload?.url || null;
      if (!uploadedUrl) throw new Error('Evidence upload did not return a URL.');
      setEvidenceUrl(uploadedUrl);
      showToast('Evidence photo attached.', 'success');
    } catch (e) {
      setErrorMsg(
        getErrorMessage(
          e,
          'Could not upload evidence photo while offline. You may still submit a text incident report.'
        )
      );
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

  const submitNow = async () => {
    if (!jobId) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const coords = await captureCoords();
      const payload = {
        reasonCode,
        description: description.trim(),
        ...(evidenceUrl ? { evidenceUrl } : {}),
        ...coords,
        terminateJob,
      };
      const outcome = await executeOrQueueOffline({
        userId: user?.id,
        actionType: 'INCIDENT_REPORT',
        endpoint: `/api/worker/deliveries/${encodeURIComponent(jobId)}/incident`,
        method: 'POST',
        payload,
        label: `Incident: ${reasonCode.replace(/_/g, ' ')}`,
        execute: () => workerApi.reportIncident(jobId, payload),
      });
      if (outcome.mode === 'queued') {
        showToast('Offline — incident report queued and will sync automatically.', 'warning');
      } else {
        showToast('Incident reported to operations dispatch.', 'success');
      }
      onReported();
      onClose();
    } catch (e) {
      setErrorMsg(getErrorMessage(e, 'Could not submit incident report.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitPress = () => {
    if (description.trim().length < 5) {
      setErrorMsg('Provide at least a short explanation of what happened.');
      return;
    }
    if (terminateJob) {
      Alert.alert(
        'Terminate this delivery?',
        'This marks the delivery FAILED and closes your active assignment. Continue?',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Terminate Delivery', style: 'destructive', onPress: () => void submitNow() },
        ]
      );
      return;
    }
    void submitNow();
  };

  return (
    <BottomSheetModal
      visible={visible && Boolean(jobId)}
      title="Report Delivery Incident"
      subtitle={
        jobId
          ? `Job ${String(jobId).slice(0, 8)}${orderId ? ` · Order #${String(orderId).slice(0, 8)}` : ''}`
          : undefined
      }
      onClose={onClose}
      footer={
        <View style={styles.footerRow}>
          <Button title="Cancel" variant="outline" onPress={onClose} style={{ flex: 1 }} />
          <Button
            title={submitting ? 'Submitting…' : 'Submit Incident'}
            variant={terminateJob ? 'danger' : 'primary'}
            loading={submitting}
            disabled={submitting || uploadingPhoto}
            onPress={handleSubmitPress}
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
        <Text style={[styles.label, { color: theme.text }]}>Reason Code</Text>
        <ChipSelector
          options={WORKER_INCIDENT_REASONS}
          value={reasonCode}
          onChange={setReasonCode}
          disabled={submitting}
        />
      </View>

      <Input
        label="Incident Details *"
        value={description}
        onChangeText={setDescription}
        placeholder="Describe what happened, who you contacted, and current status…"
        multiline
        numberOfLines={4}
        maxLength={1000}
        style={{ minHeight: 88, textAlignVertical: 'top' }}
      />

      <ImagePickerField
        label="Evidence Photo (Optional)"
        valueUri={evidenceUrl}
        busy={uploadingPhoto}
        allowCamera
        onPicked={(asset) => void handlePickEvidence(asset)}
        onCleared={() => setEvidenceUrl(null)}
      />

      <View
        style={[
          styles.terminateCard,
          {
            backgroundColor: terminateJob ? theme.dangerBg : theme.surfaceAlt,
            borderColor: terminateJob ? theme.danger : theme.border,
          },
        ]}
      >
        <View style={{ flex: 1 }}>
          <Text style={[styles.terminateTitle, { color: terminateJob ? theme.danger : theme.text }]}>
            Unable to complete — fail this delivery
          </Text>
          <Text style={[styles.terminateSub, { color: theme.textSecondary }]}>
            Enable only if the order cannot be delivered (e.g. buyer refused, severe breakdown).
          </Text>
        </View>
        <Switch
          value={terminateJob}
          onValueChange={setTerminateJob}
          trackColor={{ false: theme.borderStrong, true: theme.danger }}
          thumbColor="#FFFFFF"
        />
      </View>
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
    alignItems: 'flex-start',
    gap: Spacing.sm,
    borderWidth: 1,
    borderRadius: Radius.lg,
    padding: Spacing.md,
  },
  errorText: {
    flex: 1,
    fontSize: FontSize.xs,
    fontWeight: '700',
    lineHeight: 17,
  },
  terminateCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    borderWidth: 1,
    borderRadius: Radius.lg,
    padding: Spacing.md,
  },
  terminateTitle: {
    fontSize: FontSize.xs,
    fontWeight: '800',
  },
  terminateSub: {
    fontSize: 11,
    marginTop: 2,
    lineHeight: 16,
  },
  footerRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
});
