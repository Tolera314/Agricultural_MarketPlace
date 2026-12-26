import React, { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams } from 'expo-router';
import { Input, ScreenHeader } from '../../components/ui';
import { SupportAssistant } from '../../components/SupportAssistant';
import { FontSize, Radius, Spacing, useThemeColors } from '../../constants/theme';
import { useAuth } from '../../contexts/AuthContext';
import { buyerApi } from '../../services/buyerApi';
import { farmerApi } from '../../services/farmerApi';
import { workerApi } from '../../services/workerApi';
import { getErrorMessage } from '../../utils/format';

const CATEGORIES = [
  { id: 'ORDER_ISSUE', label: 'Order / Delivery' },
  { id: 'PAYMENT_INQUIRY', label: 'Payment' },
  { id: 'PRODUCE_QUALITY', label: 'Quality' },
  { id: 'GENERAL', label: 'General' },
] as const;

export default function SupportScreen() {
  const theme = useThemeColors();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { orderId: initialOrderId } = useLocalSearchParams<{ orderId?: string }>();
  const [subject, setSubject] = useState(
    initialOrderId ? `Inquiry for order ${String(initialOrderId).slice(0, 8)}` : ''
  );
  const [category, setCategory] = useState<string>(initialOrderId ? 'ORDER_ISSUE' : 'GENERAL');
  const [orderId, setOrderId] = useState(initialOrderId || '');
  const [busy, setBusy] = useState(false);
  const role = user?.role === 'FARMER' ? 'farmer' : user?.role === 'DELIVERY_WORKER' ? 'driver' : 'buyer';

  const escalate = async (text: string) => {
    setBusy(true);
    try {
      const payload = {
        subject: subject.trim() || 'AgriMarket support inquiry',
        message: text.trim() || 'Support assistance requested.',
        category,
        ...(orderId.trim() ? { orderId: orderId.trim() } : {}),
      };
      if (user?.role === 'FARMER') await farmerApi.support(payload);
      else if (user?.role === 'DELIVERY_WORKER') await workerApi.support(payload);
      else await buyerApi.support(payload);
      Alert.alert('Support ticket submitted', 'Our team has logged your ticket and will respond promptly.');
    } catch (e: unknown) {
      Alert.alert('Support error', getErrorMessage(e, 'Unable to submit your support request.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={[
        styles.screen,
        { backgroundColor: theme.background, paddingTop: insets.top, paddingBottom: insets.bottom },
      ]}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <View style={{ padding: Spacing.lg, paddingBottom: 0 }}>
        <ScreenHeader
          title="AI Assistant & Support"
          subtitle="Ask AgriMarket AI or open a support ticket"
        />
        {user ? (
          <>
            <Input
              label="Subject"
              value={subject}
              onChangeText={setSubject}
              placeholder="e.g. Delivery update, payment question, produce quality"
            />
            <View style={styles.catRow}>
              {CATEGORIES.map((c) => {
                const active = category === c.id;
                return (
                  <TouchableOpacity
                    key={c.id}
                    onPress={() => setCategory(c.id)}
                    style={[
                      styles.catPill,
                      {
                        borderColor: active ? theme.primary : theme.border,
                        backgroundColor: active ? theme.primary : theme.surface,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.catText,
                        { color: active ? theme.primaryOnDarkText : theme.textSecondary },
                      ]}
                    >
                      {c.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            {user.role === 'BUYER' ? (
              <Input
                label="Order ID (optional)"
                value={orderId}
                onChangeText={setOrderId}
                placeholder="Paste related order ID if applicable"
              />
            ) : null}
          </>
        ) : null}
      </View>
      <SupportAssistant role={role} busy={busy} onEscalate={user ? escalate : undefined} />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  catRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs, marginBottom: Spacing.sm },
  catPill: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: Radius.full,
    borderWidth: 1,
  },
  catText: { fontSize: FontSize.xs, fontWeight: '700' },
});
