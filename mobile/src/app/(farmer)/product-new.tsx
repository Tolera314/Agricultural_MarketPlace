import React, { useState } from 'react';
import { Alert, Image, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { farmerApi, UploadedImageResponse } from '../../services/farmerApi';
import { getErrorMessage, unwrapResponse } from '../../utils/format';
import { Button, Input, ScreenHeader } from '../../components/ui';
import { Colors, FontSize, Radius, Spacing } from '../../constants/theme';

const UNITS = ['kg', 'quintal', 'ton', 'liter', 'piece', 'bunch', 'crate'];
const GRADES = ['A', 'B', 'C'];
const HANDLING_OPTIONS = [
  { value: 'STANDARD_DRY', label: 'Standard Dry Box' },
  { value: 'VENTILATED_CRATE', label: 'Ventilated Crates' },
  { value: 'COLD_CHAIN_REFRIGERATED', label: 'Cold Chain / Reefer' },
  { value: 'BULK_GRAIN_SACK', label: 'Bulk Grain Sacks' },
  { value: 'FRAGILE_PERISHABLE', label: 'Fragile Produce' },
];

export default function NewProductScreen() {
  const router = useRouter();
  const [form, setForm] = useState({
    name: '', description: '', category: '', pricePerUnit: '', unit: 'kg', stockQuantity: '',
    qualityGrade: 'A', minBulkOrderQty: '', cargoVolumePerUnitM3: '', handlingRequirement: 'STANDARD_DRY',
  });
  const [intercityEligible, setIntercityEligible] = useState(true);
  const [image, setImage] = useState<{ uri: string; name: string; type: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }));

  const pickImage = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permission needed', 'Allow photo access to attach a product image.');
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
    if (!form.name.trim()) { setError('Product name is required.'); return; }
    const price = Number(form.pricePerUnit);
    if (!price || price <= 0) { setError('Enter a valid price per unit.'); return; }
    const stock = Number(form.stockQuantity);
    if (!stock || stock <= 0) { setError('Enter available stock quantity.'); return; }
    setSaving(true); setError(null);
    try {
      let imageUrl: string | undefined;
      let imagePublicId: string | undefined;
      if (image) {
        setUploading(true);
        const up = await farmerApi.uploadProductImage(image.uri, image.name, image.type);
        const d = unwrapResponse<UploadedImageResponse>(up);
        imageUrl = d?.secureUrl || d?.url;
        imagePublicId = d?.publicId;
        setUploading(false);
      }
      await farmerApi.createProduct({
        name: form.name.trim(),
        description: form.description.trim() || undefined,
        category: form.category || undefined,
        categoryId: form.category || undefined,
        pricePerUnit: price,
        unit: form.unit,
        stockQuantity: stock,
        imageUrl,
        imagePublicId,
        qualityGrade: form.qualityGrade,
        intercityEligible,
        minBulkOrderQty: form.minBulkOrderQty ? Number(form.minBulkOrderQty) : undefined,
        cargoVolumePerUnitM3: form.cargoVolumePerUnitM3 ? Number(form.cargoVolumePerUnitM3) : undefined,
        handlingRequirement: form.handlingRequirement,
      });
      Alert.alert('Product created', 'Your listing has been submitted. It will appear once approved/published per platform rules.', [
        { text: 'OK', onPress: () => router.back() },
      ]);
    } catch (e: unknown) {
      setError(getErrorMessage(e, 'Could not create product.'));
    } finally { setSaving(false); setUploading(false); }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <ScreenHeader title="New Product" subtitle="List fresh produce for buyers" />

        <View style={styles.card}>
          <Text style={styles.label}>Product photo</Text>
          {image ? (
            <View style={styles.imgWrap}>
              <Image source={{ uri: image.uri }} style={styles.preview} />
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

          <Input label="Product name *" value={form.name} onChangeText={(v) => set('name', v)} placeholder="e.g. Fresh Tomatoes" />
          <Input label="Category" value={form.category} onChangeText={(v) => set('category', v)} placeholder="e.g. Vegetables" />
          <Input
            label="Price per unit (ETB) *"
            value={form.pricePerUnit}
            onChangeText={(v) => set('pricePerUnit', v)}
            keyboardType="decimal-pad"
            placeholder="0.00"
          />
          <Input label="Available stock *" value={form.stockQuantity} onChangeText={(v) => set('stockQuantity', v)} keyboardType="number-pad" placeholder="e.g. 500" />
          <Text style={styles.label}>Unit</Text>
          <View style={styles.chipRow}>
            {UNITS.map((u) => (
              <Chip key={u} label={u} active={form.unit === u} onPress={() => set('unit', u)} />
            ))}
          </View>
          <Input label="Description" value={form.description} onChangeText={(v) => set('description', v)} multiline placeholder="Quality, harvest date, packaging…" />

          <Text style={styles.label}>Quality grade</Text>
          <View style={styles.chipRow}>
            {GRADES.map((g) => (
              <Chip key={g} label={`Grade ${g}`} active={form.qualityGrade === g} onPress={() => set('qualityGrade', g)} />
            ))}
          </View>

          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>Eligible for intercity freight</Text>
              <Text style={styles.note}>Allow this produce to be consolidated onto inter-city delivery routes.</Text>
            </View>
            <Switch value={intercityEligible} onValueChange={setIntercityEligible} trackColor={{ true: Colors.primary }} />
          </View>

          {intercityEligible ? (
            <>
              <Input
                label="Min bulk order qty"
                value={form.minBulkOrderQty}
                onChangeText={(v) => set('minBulkOrderQty', v)}
                keyboardType="number-pad"
                placeholder="e.g. 100"
              />
              <Input
                label="Volume per unit (m³)"
                value={form.cargoVolumePerUnitM3}
                onChangeText={(v) => set('cargoVolumePerUnitM3', v)}
                keyboardType="decimal-pad"
                placeholder="e.g. 0.003"
              />
              <Text style={styles.label}>Handling requirement</Text>
              <View style={styles.chipRow}>
                {HANDLING_OPTIONS.map((h) => (
                  <Chip
                    key={h.value}
                    label={h.label}
                    active={form.handlingRequirement === h.value}
                    onPress={() => set('handlingRequirement', h.value)}
                  />
                ))}
              </View>
            </>
          ) : null}
          <Text style={styles.note}>
            Products may require admin verification before appearing in the marketplace. Drafts are saved to your account.
          </Text>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <Button
            title={uploading ? 'Uploading photo…' : saving ? 'Publishing…' : 'Publish Product'}
            onPress={save}
            loading={saving || uploading}
          />
        </View>
        <View style={{ height: 40 }} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Chip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <TouchableOpacity
      onPress={onPress}
      style={[chipStyles.chip, active && chipStyles.chipActive]}
    >
      <Text style={[chipStyles.text, active && chipStyles.textActive]}>{label}</Text>
    </TouchableOpacity>
  );
}
const chipStyles = StyleSheet.create({
  chip: {
    paddingHorizontal: Spacing.md, paddingVertical: 7, borderRadius: Radius.full,
    backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border, marginRight: Spacing.sm, marginBottom: Spacing.sm,
  },
  chipActive: { backgroundColor: Colors.primaryLight, borderColor: Colors.primary },
  text: { fontSize: FontSize.xs, fontWeight: '600', color: Colors.textSecondary },
  textActive: { color: Colors.primary },
});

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
  note: { fontSize: FontSize.xs, color: Colors.textMuted, lineHeight: 16, marginBottom: Spacing.md },
  error: { fontSize: FontSize.xs, color: Colors.danger, marginBottom: Spacing.md },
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
