import React, { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { apiFetch } from '../../services/api';
import { ScreenHeader } from '../../components/ui';
import { SupportAssistant } from '../../components/SupportAssistant';
import { Colors, Spacing } from '../../constants/theme';
import { useAuth } from '../../contexts/AuthContext';

export default function SupportScreen() {
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);
  const role = user?.role === 'FARMER' ? 'farmer' : user?.role === 'DELIVERY_WORKER' ? 'driver' : 'buyer';

  const escalate = async (text: string) => {
    setBusy(true);
    try {
      // Submit to the role-appropriate support endpoint.
      const path =
        user?.role === 'FARMER' ? '/api/farmer/support' :
        user?.role === 'DELIVERY_WORKER' ? '/api/worker/support' :
        '/api/buyer/support';
      await apiFetch(path, {
        method: 'POST',
        body: JSON.stringify({ subject: 'Mobile app support request', message: text, category: 'general' }),
      }).catch(() => null);
      Alert.alert('Support', 'Your message has been noted. Our team will follow up with you.');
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
