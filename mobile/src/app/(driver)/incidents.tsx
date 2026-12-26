import React, { useCallback, useEffect, useState } from 'react';
import { KeyboardAvoidingView, Linking, Platform, ScrollView, Share, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useToast } from '../../contexts/ToastContext';
import { workerApi } from '../../services/workerApi';
import { fetchSupportConfig, type SupportConfig } from '../../services/publicConfigApi';
import { useAsyncResource } from '../../hooks/useAsyncResource';
import { getErrorMessage, unwrapResponse } from '../../utils/format';
import { Button, Card, Divider, Input, ScreenHeader } from '../../components/ui';
import { ReportIncidentModal } from '../../components/driver/ReportIncidentModal';
import { FontSize, Radius, Spacing, useThemeColors } from '../../constants/theme';
import { DeliveryJob } from '../../types';

const GUIDELINES: readonly { title: string; body: string }[] = [
  {
    title: 'Perishable Produce Protection',
    body: 'If a buyer cannot be reached within 15 minutes, never leave produce unattended. File an incident and return the batch to the pickup hub.',
  },
  {
    title: 'Cash on Delivery (COD) Protection',
    body: 'Never release goods before receiving the exact cash total or confirming digital payment verification.',
  },
  {
    title: 'Weight & Packaging Discrepancies',
    body: 'Verify produce weight on farm handover. If actual cargo exceeds your vehicle capacity, log an incident immediately.',
  },
];

export default function DriverIncidentsScreen() {
  const theme = useThemeColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { showToast } = useToast();

  const [incidentOpen, setIncidentOpen] = useState(false);
  const [subject, setSubject] = useState('Driver Support Request');
  const [message, setMessage] = useState('');
  const [sendingTicket, setSendingTicket] = useState(false);
  const [supportConfig, setSupportConfig] = useState<SupportConfig>({
    supportContact: null,
    supportEmail: 'support@agrimarket.et',
    dispatchHotlineShort: null,
  });

  useEffect(() => {
    void fetchSupportConfig().then(setSupportConfig);
  }, []);

  const fetchActive = useCallback(async (): Promise<DeliveryJob | null> => {
    const res = await workerApi.activeDelivery().catch(() => null);
    const payload = unwrapResponse<DeliveryJob | { delivery?: DeliveryJob; job?: DeliveryJob } | null>(res);
    if (!payload) return null;
    if ('delivery' in payload && payload.delivery) return payload.delivery;
    if ('job' in payload && payload.job) return payload.job;
    return 'id' in payload ? (payload as DeliveryJob) : null;
  }, []);

  const { data: activeJob, reload } = useAsyncResource(fetchActive, 'Could not check active delivery.');

  const dial = (num: string | null) => {
    if (!num) {
      showToast(
        supportConfig.supportEmail
          ? `Email operations desk: ${supportConfig.supportEmail}`
          : 'Submit a support ticket below.',
        'info'
      );
      return;
    }
    void Linking.openURL(`tel:${num.replace(/\s+/g, '')}`).catch(() => {
      showToast(`Dial ${num} from your phone app.`, 'info');
    });
  };

  const shareHotline = async () => {
    const parts = [supportConfig.dispatchHotlineShort, supportConfig.supportContact].filter(Boolean);
    const contactText = parts.length > 0 ? parts.join(' / ') : supportConfig.supportEmail || 'AgriMarket Operations Desk';
    await Share.share({
      message: `AgriMarket Dispatch Support: ${contactText}`,
    }).catch(() => {});
  };

  const submitTicket = async () => {
    if (message.trim().length < 5) {
      showToast('Enter your question or issue details first.', 'warning');
      return;
    }
    setSendingTicket(true);
    try {
      await workerApi.support({
        subject: subject.trim() || 'Driver Support Request',
        message: message.trim(),
      });
      setMessage('');
      showToast('Support ticket submitted to operations desk.', 'success');
    } catch (e) {
      showToast(getErrorMessage(e, 'Could not submit support ticket.'), 'error');
    } finally {
      setSendingTicket(false);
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
      >
      <ScreenHeader
        title="Support & Incidents"
        subtitle="24/7 dispatch hotline, delivery exceptions & ticket desk"
        right={
          <TouchableOpacity
            onPress={() => router.back()}
            style={[styles.backBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
          >
            <Ionicons name="arrow-back" size={18} color={theme.text} />
          </TouchableOpacity>
        }
      />

      <Card style={{ marginBottom: Spacing.md }}>
        <View style={styles.cardRow}>
          <View style={[styles.iconBox, { backgroundColor: theme.primaryTint }]}>
            <Ionicons name="call" size={20} color={theme.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.cardTitle, { color: theme.text }]}>Direct Dispatch Hotline</Text>
            <Text style={[styles.hotlineNum, { color: theme.primary }]}>
              {[supportConfig.dispatchHotlineShort, supportConfig.supportContact].filter(Boolean).join(' / ') ||
                supportConfig.supportEmail ||
                'Support desk online'}
            </Text>
          </View>
        </View>
        <Text style={[styles.cardDesc, { color: theme.textSecondary }]}>
          Call immediately for roadside breakdowns, unsafe conditions, or disputed drop-offs.
        </Text>
        <View style={styles.btnRow}>
          {supportConfig.dispatchHotlineShort ? (
            <Button
              title={`Call ${supportConfig.dispatchHotlineShort}`}
              icon="call-outline"
              onPress={() => dial(supportConfig.dispatchHotlineShort)}
              style={{ flex: 1 }}
            />
          ) : null}
          <Button
            title={supportConfig.supportContact ? 'Call Support' : 'Ticket Desk'}
            variant={supportConfig.dispatchHotlineShort ? 'secondary' : 'primary'}
            onPress={() => dial(supportConfig.supportContact)}
            style={{ flex: 1 }}
          />
          <TouchableOpacity
            onPress={() => void shareHotline()}
            accessibilityLabel="Share hotline number"
            style={[styles.shareBtn, { borderColor: theme.border, backgroundColor: theme.surfaceAlt }]}
          >
            <Ionicons name="share-outline" size={18} color={theme.text} />
          </TouchableOpacity>
        </View>
      </Card>

      <Card style={{ marginBottom: Spacing.md }}>
        <View style={styles.cardRow}>
          <View style={[styles.iconBox, { backgroundColor: theme.warningBg }]}>
            <Ionicons name="shield-outline" size={20} color={theme.warning} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.cardTitle, { color: theme.text }]}>Active Delivery Exception</Text>
            <Text style={[styles.cardDesc, { color: theme.textSecondary }]}>
              {activeJob
                ? `${activeJob.product || 'Order'} · ${String(activeJob.status || '').replace(/_/g, ' ')}`
                : 'No local delivery currently assigned to report.'}
            </Text>
          </View>
        </View>
        <Button
          title={
            activeJob ? 'Report Incident on Active Delivery' : 'No Active Job to Report'
          }
          variant={activeJob ? 'danger' : 'outline'}
          disabled={!activeJob}
          onPress={() => setIncidentOpen(true)}
          style={{ marginTop: Spacing.sm }}
        />
      </Card>

      <Card style={{ marginBottom: Spacing.md }}>
        <Text style={[styles.cardTitle, { color: theme.text }]}>Message Operations Desk</Text>
        <Divider />
        <Input label="Subject" value={subject} onChangeText={setSubject} />
        <Input
          label="Details"
          value={message}
          onChangeText={setMessage}
          placeholder="Explain your issue or payout question…"
          multiline
          numberOfLines={3}
          style={{ minHeight: 76, textAlignVertical: 'top' }}
        />
        <Button
          title={sendingTicket ? 'Sending…' : 'Send Support Ticket'}
          loading={sendingTicket}
          onPress={() => void submitTicket()}
        />
        <Button
          title="Open AI Assistant Chat"
          variant="ghost"
          icon="sparkles-outline"
          onPress={() => router.push('/shared/support')}
          style={{ marginTop: Spacing.xs }}
        />
      </Card>

      <Card>
        <Text style={[styles.cardTitle, { color: theme.text }]}>
          Logistics Exception Guidelines
        </Text>
        <Divider />
        {GUIDELINES.map((g, i) => (
          <View key={g.title} style={i > 0 ? [styles.guideItem, { borderTopColor: theme.border }] : styles.guideFirst}>
            <Text style={[styles.guideTitle, { color: theme.text }]}>{g.title}</Text>
            <Text style={[styles.guideBody, { color: theme.textSecondary }]}>{g.body}</Text>
          </View>
        ))}
      </Card>

      <ReportIncidentModal
        visible={incidentOpen}
        jobId={activeJob?.id ?? null}
        orderId={activeJob?.orderId ?? null}
        onClose={() => setIncidentOpen(false)}
        onReported={reload}
      />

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
  cardRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  iconBox: {
    width: 42,
    height: 42,
    borderRadius: Radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: { fontSize: FontSize.md, fontWeight: '800' },
  hotlineNum: { fontSize: FontSize.md, fontWeight: '900', marginTop: 2 },
  cardDesc: { fontSize: FontSize.xs, marginTop: Spacing.xs, lineHeight: 18 },
  btnRow: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.md, alignItems: 'center' },
  shareBtn: {
    width: 44,
    height: 44,
    borderRadius: Radius.lg,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  guideFirst: { paddingTop: 2 },
  guideItem: { paddingTop: Spacing.sm, marginTop: Spacing.sm, borderTopWidth: 1 },
  guideTitle: { fontSize: FontSize.xs, fontWeight: '800' },
  guideBody: { fontSize: FontSize.xs, marginTop: 2, lineHeight: 18 },
});
