import React, { useCallback } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { farmerApi } from '../../services/farmerApi';
import { useAsyncResource } from '../../hooks/useAsyncResource';
import { unwrapResponse } from '../../utils/format';
import { ProductForm } from '../../components/farmer/ProductForm';
import { ErrorView, LoadingView, ScreenHeader, StatusBadge } from '../../components/ui';
import { Radius, Spacing, useThemeColors } from '../../constants/theme';
import { FarmerDashboard, ProductListing } from '../../types';

interface EditPayload {
  product: ProductListing;
  verificationStatus?: string | null;
}

export default function EditProductScreen() {
  const theme = useThemeColors();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();

  const fetchProduct = useCallback(async (): Promise<EditPayload> => {
    if (!id) throw new Error('Product ID is required.');
    const [prodRes, dashRes] = await Promise.all([
      farmerApi.productById(id),
      farmerApi.dashboard().catch(() => null),
    ]);
    const found = unwrapResponse<ProductListing>(prodRes);
    if (!found) throw new Error('Product not found.');
    const dash = unwrapResponse<FarmerDashboard>(dashRes);
    return {
      product: found,
      verificationStatus: dash?.profile?.verificationStatus ?? null,
    };
  }, [id]);

  const { data, loading, error, reload } = useAsyncResource(
    fetchProduct,
    'Failed to load product.'
  );

  if (loading && !data) return <LoadingView label="Loading product…" />;
  if (error || !data?.product) {
    return <ErrorView message={error || 'Product not found.'} onRetry={reload} />;
  }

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
          title="Edit Product"
          subtitle={data.product.name}
          right={
            <View style={styles.headerRight}>
              <StatusBadge status={data.product.status} />
              <TouchableOpacity
                onPress={() => router.back()}
                style={[styles.backBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
              >
                <Ionicons name="arrow-back" size={18} color={theme.text} />
              </TouchableOpacity>
            </View>
          }
        />

        <ProductForm
          key={data.product.id}
          mode="edit"
          initialProduct={data.product}
          verificationStatus={data.verificationStatus}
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
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: Radius.full,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
