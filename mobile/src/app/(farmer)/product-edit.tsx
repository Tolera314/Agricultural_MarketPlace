import React, { useCallback, useState } from 'react';
import { Alert, Image, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { farmerApi, UploadedImageResponse } from '../../services/farmerApi';
import { useAsyncResource } from '../../hooks/useAsyncResource';
import { extractList, getErrorMessage, unwrapResponse } from '../../utils/format';
import { Button, ErrorView, Input, LoadingView, ScreenHeader, StatusBadge } from '../../components/ui';
import { Colors, FontSize, Radius, Spacing } from '../../constants/theme';
import { ProductListing } from '../../types';

const UNITS = ['kg', 'quintal', 'ton', 'liter', 'piece', 'bunch', 'crate'];
const STATUSES = ['ACTIVE', 'PAUSED', 'OUT_OF_STOCK'];
const GRADES = ['A', 'B', 'C'];
const HANDLING_OPTIONS = [
  { value: 'STANDARD_DRY', label: 'Standard Dry Box' },
  { value: 'VENTILATED_CRATE', label: 'Ventilated Crates' },
  { value: 'COLD_CHAIN_REFRIGERATED', label: 'Cold Chain / Reefer' },
  { value: 'BULK_GRAIN_SACK', label: 'Bulk Grain Sacks' },
  { value: 'FRAGILE_PERISHABLE', label: 'Fragile Produce' },
];

export default function EditProductScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [draft, setDraft] = useState<{
    name: string;
    description: string;
    category: string;
    pricePerUnit: string;
    unit: string;
    stockQuantity: string;
    status: string;
    qualityGrade: string;
    minBulkOrderQty: string;
    cargoVolumePerUnitM3: string;
    handlingRequirement: string;
  } | null>(null);
  const [image, setImage] = useState<{ uri: string; name: string; type: string } | null>(null);
  const [intercityOverride, setIntercityOverride] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);

  const fetchProduct = useCallback(async (): Promise<ProductListing> => {
    const res = await farmerApi.products();
    const list = extractList<ProductListing>(res, 'products', 'items');
    const found = list.find((x) => x.id === id);
    if (!found) throw new Error('Product not found.');
    return found;
  }, [id]);

  const { data: product, loading, error, reload } = useAsyncResource(
    fetchProduct,
    'Failed to load product.'
  );

  if (loading && !product) return <LoadingView label="Loading product…" />;
  if (error || !product) return <ErrorView message={error || 'Product not found.'} onRetry={reload} />;

  const initialCategory =
    typeof product.category === 'object' && product.category !== null
      ? product.category.name || ''
      : product.category || product.categoryName || '';

  const form = draft ?? {
    name: product.name || '',
    description: product.description || '',
    category: initialCategory,
    pricePerUnit: String(product.pricePerUnit ?? ''),
    unit: product.unit || 'kg',
    stockQuantity: String(product.stockQuantity ?? product.availableQuantity ?? ''),
    status: product.status || 'ACTIVE',
    qualityGrade: product.qualityGrade || 'A',
    minBulkOrderQty: product.minBulkOrderQty != null ? String(product.minBulkOrderQty) : '',
    cargoVolumePerUnitM3: product.cargoVolumePerUnitM3 != null ? String(product.cargoVolumePerUnitM3) : '',
    handlingRequirement: product.handlingRequirement || 'STANDARD_DRY',
  };

  const intercityEligible = intercityOverride ?? product.intercityEligible !== false;

  const set = (k: keyof typeof form, v: string) => setDraft({ ...form, [k]: v });

  const pickImage = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permission needed', 'Allow photo access to change the product image.');
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.8,
      allowsEditing: true,
      aspect: [4, 3],
    });
    if (!res.canceled && res.assets[0]) {
      const a = res.assets[0];
      setImage({ uri: a.uri, name: a.fileName || 'product.jpg', type: a.mimeType || 'image/jpeg' });
    }
  };

  const save = async () => {
    const price = Number(form.pricePerUnit);
    if (!form.name.trim() || !price || price <= 0) {
      Alert.alert('Invalid', 'Name and a positive price are required.');
      return;
    }
    setSaving(true);
    try {
      let imageUrl: string | undefined;
      let imagePublicId: string | undefined;
      if (image) {
        const up = await farmerApi.uploadProductImage(image.uri, image.name, image.type);
        const d = unwrapResponse<UploadedImageResponse>(up);
        imageUrl = d?.secureUrl || d?.url;
        imagePublicId = d?.publicId;
      }
      await farmerApi.updateProduct(id, {
        name: form.name.trim(),
        description: form.description.trim() || undefined,
        category: form.category || undefined,
        categoryId: form.category || undefined,
        pricePerUnit: price,
        unit: form.unit,
        stockQuantity: Number(form.stockQuantity) || undefined,
        status: form.status,
        imageUrl,
        imagePublicId,
        qualityGrade: form.qualityGrade,
        intercityEligible,
        minBulkOrderQty: form.minBulkOrderQty ? Number(form.minBulkOrderQty) : undefined,
        cargoVolumePerUnitM3: form.cargoVolumePerUnitM3 ? Number(form.cargoVolumePerUnitM3) : undefined,
        handlingRequirement: form.handlingRequirement,
      });
      Alert.alert('Saved', 'Product updated.', [{ text: 'OK', onPress: () => router.back() }]);
    } catch (e: unknown) {
      Alert.alert('Error', getErrorMessage(e, 'Update failed.'));
    } finally {
      setSaving(false);
    }
  };

  const existingImg = (() => {
    const imgs = product.images;
    if (Array.isArray(imgs) && imgs.length) {
      const first = imgs[0];
      return typeof first === 'string' ? first : first?.url;
    }
    return product.imageUrl || null;
  })();
  const previewUri = image?.uri || existingImg;

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <ScreenHeader title="Edit Product" subtitle={product.name} right={<StatusBadge status={product.status} />} />
        <View style={styles.card}>
          <Text style={styles.label}>Product photo</Text>
          {previewUri ? (
            <View style={styles.imgWrap}>
              <Image source={{ uri: previewUri }} style={styles.preview} />
              <TouchableOpacity style={styles.changeBtn} onPress={pickImage}>
                <Text style={styles.changeText}>Change</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity style={styles.pickBtn} onPress={pickImage}>
              <Ionicons name="camera-outline" size={22} color={Colors.primary} />
              <Text style={styles.pickText}>Add product photo</Text>
            </TouchableOpacity>
          )}

          <Input label="Product name *" value={form.name} onChangeText={(v) => set('name', v)} />
          <Input label="Category" value={form.category} onChangeText={(v) => set('category', v)} />
          <Input label="Price per unit (ETB) *" value={form.pricePerUnit} onChangeText={(v) => set('pricePerUnit', v)} keyboardType="decimal-pad" />
          <Input label="Stock quantity" value={form.stockQuantity} onChangeText={(v) => set('stockQuantity', v)} keyboardType="number-pad" />
          <Text style={styles.label}>Unit</Text>
          <View style={styles.chipRow}>
            {UNITS.map((u) => (
              <TouchableOpacity key={u} style={[styles.chip, form.unit === u && styles.chipActive]} onPress={() => set('unit', u)}>
                <Text style={[styles.chipText, form.unit === u && styles.chipTextActive]}>{u}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <Text style={styles.label}>Availability</Text>
          <View style={styles.chipRow}>
            {STATUSES.map((s) => (
              <TouchableOpacity key={s} style={[styles.chip, form.status === s && styles.chipActive]} onPress={() => set('status', s)}>
                <Text style={[styles.chipText, form.status === s && styles.chipTextActive]}>{s.replace(/_/g, ' ')}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <Input label="Description" value={form.description} onChangeText={(v) => set('description', v)} multiline />

          <Text style={styles.label}>Quality grade</Text>
          <View style={styles.chipRow}>
            {GRADES.map((g) => (
              <TouchableOpacity key={g} style={[styles.chip, form.qualityGrade === g && styles.chipActive]} onPress={() => set('qualityGrade', g)}>
                <Text style={[styles.chipText, form.qualityGrade === g && styles.chipTextActive]}>Grade {g}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>Eligible for intercity freight</Text>
            </View>
            <Switch value={intercityEligible} onValueChange={setIntercityOverride} trackColor={{ true: Colors.primary }} />
          </View>

          {intercityEligible ? (
            <>
              <Input
                label="Min bulk order qty"
                value={form.minBulkOrderQty}
                onChangeText={(v) => set('minBulkOrderQty', v)}
                keyboardType="number-pad"
              />
              <Input
                label="Volume per unit (m³)"
                value={form.cargoVolumePerUnitM3}
                onChangeText={(v) => set('cargoVolumePerUnitM3', v)}
                keyboardType="decimal-pad"
              />
              <Text style={styles.label}>Handling requirement</Text>
              <View style={styles.chipRow}>
                {HANDLING_OPTIONS.map((h) => (
                  <TouchableOpacity key={h.value} style={[styles.chip, form.handlingRequirement === h.value && styles.chipActive]} onPress={() => set('handlingRequirement', h.value)}>
                    <Text style={[styles.chipText, form.handlingRequirement === h.value && styles.chipTextActive]}>{h.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </>
          ) : null}

          <Button title="Save Changes" onPress={save} loading={saving} />
        </View>
        <View style={{ height: 40 }} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.lg },
  card: {
    backgroundColor: Colors.surface, borderRadius: Radius.xl, borderWidth: 1,
    borderColor: Colors.border, padding: Spacing.lg, marginTop: Spacing.md,
  },
  label: { fontSize: FontSize.sm, fontWeight: '600', color: Colors.text, marginBottom: 6 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: Spacing.md },
  switchRow: { flexDirection: 'row', alignItems: 'center', marginBottom: Spacing.md },
  chip: {
    paddingHorizontal: Spacing.md, paddingVertical: 7, borderRadius: Radius.full,
    backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border, marginRight: Spacing.sm, marginBottom: Spacing.sm,
  },
  chipActive: { backgroundColor: Colors.primaryLight, borderColor: Colors.primary },
  chipText: { fontSize: FontSize.xs, fontWeight: '600', color: Colors.textSecondary },
  chipTextActive: { color: Colors.primary },
  imgWrap: { position: 'relative', marginBottom: Spacing.md },
  preview: { width: '100%', height: 160, borderRadius: Radius.lg, backgroundColor: Colors.surfaceAlt },
  changeBtn: {
    position: 'absolute', bottom: 8, right: 8, backgroundColor: 'rgba(0,0,0,0.55)',
    borderRadius: Radius.full, paddingHorizontal: Spacing.md, paddingVertical: 4,
  },
  changeText: { color: '#fff', fontSize: FontSize.xs, fontWeight: '700' },
  pickBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    borderWidth: 1, borderColor: Colors.borderStrong, borderStyle: 'dashed',
    borderRadius: Radius.lg, paddingVertical: Spacing.lg, marginBottom: Spacing.md,
    backgroundColor: Colors.surfaceAlt,
  },
  pickText: { fontSize: FontSize.sm, fontWeight: '700', color: Colors.primary },
});
