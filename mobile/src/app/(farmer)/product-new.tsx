import React, { useCallback } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useAsyncResource } from '../../hooks/useAsyncResource';
import { farmerApi } from '../../services/farmerApi';
import { unwrapResponse } from '../../utils/format';
import { ProductForm } from '../../components/farmer/ProductForm';
import { ScreenHeader } from '../../components/ui';
import { Radius, Spacing, useThemeColors } from '../../constants/theme';
import { FarmerDashboard } from '../../types';

export default function NewProductScreen() {
  const theme = useThemeColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();

  const fetchDash = useCallback(async () => {
    const res = await farmerApi.dashboard().catch(() => null);
    return unwrapResponse<FarmerDashboard>(res);
  }, []);

  const { data } = useAsyncResource(fetchDash, 'Failed to load profile.');

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: theme.background }}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScrollView
        style={[styles.screen, { backgroundColor: theme.background }]}
        contentContainerStyle={[
          styles.content,
          { paddingTop: Math.max(Spacing.lg, insets.top + Spacing.sm), paddingBottom: insets.bottom + 48 },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        <ScreenHeader
          title="New Product"
          subtitle="List fresh produce or inter-city bulk lots"
          right={
            <TouchableOpacity
              onPress={() => router.back()}
              style={[styles.backBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
            >
              <Ionicons name="arrow-back" size={18} color={theme.text} />
            </TouchableOpacity>
          }
        />

        <ProductForm
          mode="create"
          verificationStatus={data?.profile?.verificationStatus}
          onSaved={() => router.back()}
        />

        <View style={{ height: 48 }} />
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
});
