import React, { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { ScreenHeader } from '../../components/ui';
import { SupportAssistant } from '../../components/SupportAssistant';
import { Colors, Spacing } from '../../constants/theme';
import { useAuth } from '../../contexts/AuthContext';
import { buyerApi } from '../../services/buyerApi';
import { farmerApi } from '../../services/farmerApi';
import { workerApi } from '../../services/workerApi';
import { getErrorMessage } from '../../utils/format';

export default function SupportScreen() {
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);
  const role = user?.role === 'FARMER' ? 'farmer' : user?.role === 'DELIVERY_WORKER' ? 'driver' : 'buyer';

  const escalate = async (text: string) => {
    setBusy(true);
    try {
      const payload = { subject: 'Mobile app support request', message: text, category: 'general' };
      if (user?.role === 'FARMER') await farmerApi.support(payload);
      else if (user?.role === 'DELIVERY_WORKER') await workerApi.support(payload);
      else await buyerApi.support(payload);
      Alert.alert('Support', 'Your message has been noted. Our team will follow up with you.');
    } catch (e: unknown) {
      Alert.alert('Support error', getErrorMessage(e, 'Unable to submit your support request.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.screen}>
      <View style={{ padding: Spacing.lg, paddingBottom: 0 }}>
        <ScreenHeader title="Contact Support" subtitle="Get help from the AgriMarket team" />
      </View>
      <SupportAssistant role={role} busy={busy} onEscalate={escalate} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
});
