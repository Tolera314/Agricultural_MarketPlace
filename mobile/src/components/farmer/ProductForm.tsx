import React, { useEffect, useState } from 'react';
import { StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { FontSize, Radius, Spacing, useThemeColors } from '../../constants/theme';
import { useToast } from '../../contexts/ToastContext';
import { buyerApi } from '../../services/buyerApi';
import { farmerApi, UploadedImageResponse } from '../../services/farmerApi';
import { CategoryItem, FarmerProductInput, ProductListing } from '../../types';
import {
  HANDLING_REQUIREMENT_OPTIONS,
  LISTING_STATUS_OPTIONS,
  normalizeQualityGrade,
  PRODUCT_UNIT_OPTIONS,
  QUALITY_GRADE_OPTIONS,
  validateProductForm,
} from '../../utils/farmerValidation';
import { extractList, getErrorMessage, unwrapResponse } from '../../utils/format';
import { triggerLayoutTransition } from '../../utils/motion';
import { BottomSheetModal } from '../BottomSheetModal';
import { ChipSelector } from '../ChipSelector';
import { ImagePickerField, SelectedMediaAsset } from '../ImagePickerField';
import { Button, Card, Input } from '../ui';

const FALLBACK_CATEGORIES: CategoryItem[] = [
  { id: 'vegetables', name: 'Vegetables' },
  { id: 'fruits', name: 'Fruits' },
  { id: 'grains-teff', name: 'Grains & Teff' },
  { id: 'pulses-legumes', name: 'Pulses & Legumes' },
  { id: 'spices-coffee', name: 'Spices & Coffee' },
  { id: 'dairy-eggs', name: 'Dairy & Eggs' },
];

interface ProductFormProps {
  mode: 'create' | 'edit';
  initialProduct?: ProductListing | null;
  verificationStatus?: string | null;
  onSaved: () => void;
}

function getInitialImageUri(product?: ProductListing | null): string | null {
  if (!product) return null;
  if (Array.isArray(product.images) && product.images.length > 0) {
    const first = product.images[0];
    return typeof first === 'string' ? first : first?.url || null;
  }
  return product.imageUrl || null;
}

function getInitialCategory(product?: ProductListing | null): { id: string; name: string } {
  if (!product) return { id: '', name: '' };
  const name =
    typeof product.category === 'object' && product.category !== null
      ? product.category.name || ''
      : product.category || product.categoryName || '';
  return {
    id: product.categoryId || name,
    name,
  };
}

export function ProductForm({
  mode,
  initialProduct,
  verificationStatus,
  onSaved,
}: ProductFormProps) {
  const theme = useThemeColors();
  const router = useRouter();
  const { showToast } = useToast();

  const initCat = getInitialCategory(initialProduct);

  const [name, setName] = useState(initialProduct?.name || '');
  const [categoryId, setCategoryId] = useState(initCat.id);
  const [categoryName, setCategoryName] = useState(initCat.name);
  const [pricePerUnit, setPricePerUnit] = useState(
    initialProduct?.pricePerUnit != null ? String(initialProduct.pricePerUnit) : ''
  );
  const [stockQuantity, setStockQuantity] = useState(
    initialProduct?.stockQuantity != null || initialProduct?.availableQuantity != null
      ? String(initialProduct?.stockQuantity ?? initialProduct?.availableQuantity)
      : ''
  );
  const [minOrderQty, setMinOrderQty] = useState(
    initialProduct?.minOrderQty != null ? String(initialProduct.minOrderQty) : '1'
  );
  const [unit, setUnit] = useState(initialProduct?.unit || 'kg');
  const [qualityGrade, setQualityGrade] = useState<'A' | 'B' | 'C' | 'UNGRADED'>(
    normalizeQualityGrade(initialProduct?.qualityGrade)
  );
  const [status, setStatus] = useState(initialProduct?.status || 'ACTIVE');
  const [description, setDescription] = useState(initialProduct?.description || '');

  const [bulkExpanded, setBulkExpanded] = useState(Boolean(initialProduct?.intercityEligible));
  const [intercityEligible, setIntercityEligible] = useState(
    Boolean(initialProduct?.intercityEligible)
  );
  const [minBulkOrderQty, setMinBulkOrderQty] = useState(
    initialProduct?.minBulkOrderQty != null ? String(initialProduct.minBulkOrderQty) : '100'
  );
  const [cargoVolumePerUnitM3, setCargoVolumePerUnitM3] = useState(
    initialProduct?.cargoVolumePerUnitM3 != null
      ? String(initialProduct.cargoVolumePerUnitM3)
      : '0.003'
  );
  const [handlingRequirement, setHandlingRequirement] = useState(
    initialProduct?.handlingRequirement || 'VENTILATED_CRATE'
  );

  const initialImageUri = getInitialImageUri(initialProduct);
  const [pickedAsset, setPickedAsset] = useState<SelectedMediaAsset | null>(null);
  const [existingImageUri, setExistingImageUri] = useState<string | null>(initialImageUri);
  const [categories, setCategories] = useState<CategoryItem[]>(FALLBACK_CATEGORIES);
  const [catPickerOpen, setCatPickerOpen] = useState(false);
  const [catSearch, setCatSearch] = useState('');

  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    buyerApi
      .categories()
      .then((res) => {
        if (!active) return;
        const list = extractList<CategoryItem | string>(res, 'categories', 'items');
        const normalized = list
          .map((item) =>
            typeof item === 'string'
              ? { id: item, name: item }
              : { id: item.id || item.name, name: item.name }
          )
          .filter((item) => Boolean(item.name));
        if (normalized.length > 0) setCategories(normalized);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const filteredCats = categories.filter((c) =>
    c.name.toLowerCase().includes(catSearch.trim().toLowerCase())
  );

  const handleSave = async () => {
    const err = validateProductForm({
      name,
      pricePerUnit,
      stockQuantity,
      minOrderQty,
      intercityEligible,
      minBulkOrderQty,
      cargoVolumePerUnitM3,
    });
    if (err) {
      setErrorMsg(err);
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    try {
      let imageUrl: string | undefined;
      let imagePublicId: string | undefined;

      if (pickedAsset) {
        setUploading(true);
        const up = await farmerApi.uploadProductImage(
          pickedAsset.uri,
          pickedAsset.name,
          pickedAsset.type
        );
        const d = unwrapResponse<UploadedImageResponse>(up);
        imageUrl = d?.secureUrl || d?.url;
        imagePublicId = d?.publicId;
        setUploading(false);
      }

      const payload: FarmerProductInput = {
        name: name.trim(),
        description: description.trim() || undefined,
        category: categoryName || undefined,
        categoryId: categoryId || categoryName || undefined,
        pricePerUnit: Number(pricePerUnit),
        unit,
        stockQuantity: Number(stockQuantity),
        minOrderQty: minOrderQty.trim() ? Number(minOrderQty) : 1,
        qualityGrade,
        intercityEligible,
        ...(intercityEligible
          ? {
              minBulkOrderQty: minBulkOrderQty.trim() ? Number(minBulkOrderQty) : undefined,
              cargoVolumePerUnitM3: cargoVolumePerUnitM3.trim()
                ? Number(cargoVolumePerUnitM3)
                : undefined,
              handlingRequirement,
            }
          : {}),
        status,
        ...(imageUrl
          ? { imageUrl, imagePublicId }
          : mode === 'edit' && Boolean(initialImageUri) && !existingImageUri && !pickedAsset
            ? { removeImage: true }
            : {}),
      };

      if (mode === 'create') {
        await farmerApi.createProduct(payload);
        showToast('Product listing submitted!', 'success');
      } else if (initialProduct?.id) {
        await farmerApi.updateProduct(initialProduct.id, payload);
        showToast('Product listing updated!', 'success');
      }

      onSaved();
    } catch (e) {
      setErrorMsg(getErrorMessage(e, 'Could not save product listing.'));
    } finally {
      setUploading(false);
      setSaving(false);
    }
  };

  const isUnverified =
    verificationStatus && String(verificationStatus).toUpperCase() !== 'VERIFIED';

  return (
    <Card style={styles.card}>
      {isUnverified ? (
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={() => router.push('/(onboarding)/verification-status')}
          style={[
            styles.verifyNotice,
            { backgroundColor: theme.warningBg, borderColor: theme.warning },
          ]}
        >
          <Ionicons name="shield-outline" size={16} color={theme.warning} />
          <Text style={[styles.verifyText, { color: theme.text }]}>
            Farm verification is {String(verificationStatus).replace(/_/g, ' ')}. Platform
            verification or unverified listing limits may apply.
          </Text>
          <Ionicons name="chevron-forward" size={15} color={theme.warning} />
        </TouchableOpacity>
      ) : null}

      <ImagePickerField
        label="Product Photo"
        valueUri={pickedAsset?.uri || existingImageUri}
        busy={uploading}
        allowCamera
        onPicked={(asset) => setPickedAsset(asset)}
        onCleared={() => {
          setPickedAsset(null);
          setExistingImageUri(null);
        }}
      />

      <Input
        label="Product Name *"
        value={name}
        onChangeText={setName}
        placeholder="e.g. Fresh Red Tomatoes"
      />

      <View style={{ marginBottom: Spacing.md }}>
        <Text style={[styles.label, { color: theme.text }]}>Category</Text>
        <TouchableOpacity
          onPress={() => setCatPickerOpen(true)}
          style={[
            styles.pickerBtn,
            { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
          ]}
        >
          <Text
            style={[
              styles.pickerText,
              { color: categoryName ? theme.text : theme.textMuted },
            ]}
          >
            {categoryName || 'Select produce category'}
          </Text>
          <Ionicons name="chevron-down" size={16} color={theme.textMuted} />
        </TouchableOpacity>
      </View>

      <View style={styles.twoCol}>
        <View style={{ flex: 1 }}>
          <Input
            label="Price / Unit (ETB) *"
            value={pricePerUnit}
            onChangeText={setPricePerUnit}
            keyboardType="decimal-pad"
            placeholder="0.00"
          />
        </View>
        <View style={{ flex: 1 }}>
          <Input
            label="Available Stock *"
            value={stockQuantity}
            onChangeText={setStockQuantity}
            keyboardType="numeric"
            placeholder="e.g. 500"
          />
        </View>
      </View>

      <View style={styles.fieldGroup}>
        <Text style={[styles.label, { color: theme.text }]}>Unit</Text>
        <ChipSelector options={PRODUCT_UNIT_OPTIONS} value={unit} onChange={setUnit} horizontal />
      </View>

      <View style={styles.fieldGroup}>
        <Text style={[styles.label, { color: theme.text }]}>Quality Grade</Text>
        <ChipSelector
          options={QUALITY_GRADE_OPTIONS}
          value={qualityGrade}
          onChange={setQualityGrade}
          horizontal
        />
      </View>

      <Input
        label="Minimum Order Quantity"
        value={minOrderQty}
        onChangeText={setMinOrderQty}
        keyboardType="numeric"
        placeholder="1"
      />

      {mode === 'edit' ? (
        <View style={styles.fieldGroup}>
          <Text style={[styles.label, { color: theme.text }]}>Listing Availability</Text>
          <ChipSelector
            options={LISTING_STATUS_OPTIONS}
            value={status}
            onChange={setStatus}
            horizontal
          />
        </View>
      ) : null}

      <TouchableOpacity
        activeOpacity={0.8}
        onPress={() => {
          triggerLayoutTransition();
          setBulkExpanded((v) => !v);
        }}
        style={[
          styles.bulkHeader,
          { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
        ]}
      >
        <Ionicons name="bus-outline" size={18} color={theme.primary} />
        <Text style={[styles.bulkTitle, { color: theme.text }]}>
          Inter-City Bulk Logistics
        </Text>
        <Ionicons
          name={bulkExpanded ? 'chevron-up' : 'chevron-down'}
          size={16}
          color={theme.textMuted}
        />
      </TouchableOpacity>

      {bulkExpanded ? (
        <View
          style={[
            styles.bulkBody,
            { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
          ]}
        >
          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.switchTitle, { color: theme.text }]}>
                Eligible for Inter-City Bulk Freight
              </Text>
              <Text style={[styles.switchSub, { color: theme.textSecondary }]}>
                Allow commercial trucks to consolidate wholesale orders from your farm gate.
              </Text>
            </View>
            <Switch
              value={intercityEligible}
              onValueChange={setIntercityEligible}
              trackColor={{ false: theme.borderStrong, true: theme.primary }}
            />
          </View>

          {intercityEligible ? (
            <>
              <View style={styles.twoCol}>
                <View style={{ flex: 1 }}>
                  <Input
                    label="Min Bulk Qty"
                    value={minBulkOrderQty}
                    onChangeText={setMinBulkOrderQty}
                    keyboardType="numeric"
                    placeholder="100"
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Input
                    label="Volume / Unit (m³)"
                    value={cargoVolumePerUnitM3}
                    onChangeText={setCargoVolumePerUnitM3}
                    keyboardType="decimal-pad"
                    placeholder="0.003"
                  />
                </View>
              </View>
              <Text style={[styles.label, { color: theme.text }]}>Cargo Handling Profile</Text>
              <ChipSelector
                options={HANDLING_REQUIREMENT_OPTIONS}
                value={handlingRequirement}
                onChange={setHandlingRequirement}
              />
            </>
          ) : null}
        </View>
      ) : null}

      <Input
        label="Description"
        value={description}
        onChangeText={setDescription}
        multiline
        numberOfLines={3}
        placeholder="Harvest freshness, organic practice, or packaging notes…"
        style={{ minHeight: 80, textAlignVertical: 'top' }}
      />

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

      <Button
        title={
          uploading
            ? 'Uploading photo…'
            : saving
            ? 'Saving listing…'
            : mode === 'create'
            ? 'Publish Product'
            : 'Save Product Changes'
        }
        loading={saving || uploading}
        disabled={saving || uploading}
        onPress={() => void handleSave()}
      />

      <BottomSheetModal
        visible={catPickerOpen}
        title="Select Produce Category"
        onClose={() => setCatPickerOpen(false)}
      >
        <Input
          placeholder="Search category…"
          value={catSearch}
          onChangeText={setCatSearch}
          icon="search-outline"
        />
        <View style={styles.catList}>
          {filteredCats.map((cat) => {
            const active = categoryName === cat.name;
            return (
              <TouchableOpacity
                key={cat.id || cat.name}
                onPress={() => {
                  setCategoryId(cat.id || cat.name);
                  setCategoryName(cat.name);
                  setCatPickerOpen(false);
                }}
                style={[
                  styles.catRow,
                  {
                    backgroundColor: active ? theme.primaryTint : theme.surfaceAlt,
                    borderColor: active ? theme.primary : theme.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.catText,
                    { color: active ? theme.primary : theme.text },
                  ]}
                >
                  {cat.name}
                </Text>
                {active ? <Ionicons name="checkmark" size={16} color={theme.primary} /> : null}
              </TouchableOpacity>
            );
          })}
        </View>
      </BottomSheetModal>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: Spacing.sm },
  verifyNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    borderWidth: 1,
    borderRadius: Radius.lg,
    padding: Spacing.sm,
  },
  verifyText: { flex: 1, fontSize: FontSize.xs, fontWeight: '600', lineHeight: 17 },
  label: { fontSize: FontSize.sm, fontWeight: '600', marginBottom: 6 },
  pickerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: Radius.lg,
    paddingHorizontal: Spacing.md,
    minHeight: 46,
  },
  pickerText: { fontSize: FontSize.md, fontWeight: '500' },
  twoCol: { flexDirection: 'row', gap: Spacing.sm },
  fieldGroup: { marginBottom: Spacing.xs },
  bulkHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    borderWidth: 1,
    borderRadius: Radius.lg,
    padding: Spacing.md,
  },
  bulkTitle: { flex: 1, fontSize: FontSize.sm, fontWeight: '800' },
  bulkBody: {
    borderWidth: 1,
    borderRadius: Radius.lg,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  switchTitle: { fontSize: FontSize.xs, fontWeight: '800' },
  switchSub: { fontSize: 11, marginTop: 2 },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    borderWidth: 1,
    borderRadius: Radius.lg,
    padding: Spacing.sm,
  },
  errorText: { flex: 1, fontSize: FontSize.xs, fontWeight: '700' },
  catList: { gap: Spacing.xs },
  catRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: Radius.lg,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.md,
  },
  catText: { fontSize: FontSize.sm, fontWeight: '700' },
});
