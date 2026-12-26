import React, { useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../contexts/AuthContext';
import { onboardingApi } from '../../services/onboardingApi';
import { getErrorMessage, unwrapResponse } from '../../utils/format';
import { Button, Card, Divider, Input, ScreenHeader } from '../../components/ui';
import { LocationPickerModal } from '../../components/map/LocationPickerModal';
import { DocumentUploadField } from '../../components/onboarding/DocumentUploadField';
import { FontSize, Radius, Spacing, useThemeColors } from '../../constants/theme';
import { AuthTokensPayload } from '../../types';

const ID_TYPES = [
  { id: 'KEBELE_ID', label: 'Kebele ID' },
  { id: 'NATIONAL_ID', label: 'Fayda / National ID' },
  { id: 'PASSPORT', label: 'Passport' },
] as const;

export default function FarmerKycScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = useThemeColors();
  const { adoptSession } = useAuth();

  const [farmName, setFarmName] = useState('');
  const [farmDescription, setFarmDescription] = useState('');
  const [region, setRegion] = useState('Oromia');
  const [woreda, setWoreda] = useState('');
  const [kebele, setKebele] = useState('');
  const [farmSizeHectares, setFarmSizeHectares] = useState('1.5');
  const [isOrganic, setIsOrganic] = useState(false);
  const [expectedProducts, setExpectedProducts] = useState('');
  const [coords, setCoords] = useState<{ latitude: number; longitude: number } | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);

  const [identityType, setIdentityType] = useState<'KEBELE_ID' | 'NATIONAL_ID' | 'PASSPORT'>('KEBELE_ID');
  const [identityNumber, setIdentityNumber] = useState('');
  const [identityDocUrl, setIdentityDocUrl] = useState('');
  const [landCertificateUrl, setLandCertificateUrl] = useState('');
  const [consentedToTerms, setConsentedToTerms] = useState(false);

  const [savingDraft, setSavingDraft] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    onboardingApi
      .getStatus()
      .then((res) => {
        if (!active) return;
        const st = unwrapResponse<{ onboardingStatus?: string; role?: string }>(res);
        if (st?.onboardingStatus === 'COMPLETED') {
          router.replace('/(farmer)/dashboard');
        } else if (st?.onboardingStatus === 'PENDING_VERIFICATION') {
          router.replace('/(onboarding)/verification-status');
        }
      })
      .catch(() => {});
    onboardingApi
      .getDraft()
      .then((res) => {
        if (!active) return;
        const d = unwrapResponse<{ draft?: Record<string, unknown> | null }>(res)?.draft;
        if (!d) return;
        if (typeof d.farmName === 'string') setFarmName(d.farmName);
        if (typeof d.farmDescription === 'string') setFarmDescription(d.farmDescription);
        if (typeof d.region === 'string') setRegion(d.region);
        if (typeof d.woreda === 'string') setWoreda(d.woreda);
        if (typeof d.kebele === 'string') setKebele(d.kebele);
        if (typeof d.expectedProducts === 'string') setExpectedProducts(d.expectedProducts);
        if (typeof d.identityNumber === 'string') setIdentityNumber(d.identityNumber);
        if (typeof d.identityDocUrl === 'string') setIdentityDocUrl(d.identityDocUrl);
        if (typeof d.landCertificateUrl === 'string') setLandCertificateUrl(d.landCertificateUrl);
        if (typeof d.farmLatitude === 'number' && typeof d.farmLongitude === 'number') {
          setCoords({ latitude: d.farmLatitude, longitude: d.farmLongitude });
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const saveDraft = async () => {
    setSavingDraft(true);
    try {
      await onboardingApi.saveDraft({
        farmName,
        farmDescription,
        region,
        woreda,
        kebele,
        expectedProducts,
        identityType,
        identityNumber,
        identityDocUrl,
        landCertificateUrl,
        farmLatitude: coords?.latitude,
        farmLongitude: coords?.longitude,
      });
      Alert.alert('Draft saved', 'Your progress has been saved.');
    } catch (e: unknown) {
      Alert.alert('Save failed', getErrorMessage(e, 'Could not save draft.'));
    } finally {
      setSavingDraft(false);
    }
  };

  const submit = async () => {
    if (farmName.trim().length < 2) {
      Alert.alert('Missing info', 'Enter your farm or enterprise name (at least 2 characters).');
      return;
    }
    if (!coords) {
      Alert.alert('Farm location required', 'Pin your farm coordinates on the map or use GPS.');
      return;
    }
    if (!identityNumber.trim()) {
      Alert.alert('ID required', 'Enter your identification number.');
      return;
    }
    if (!consentedToTerms) {
      Alert.alert('Terms required', 'Confirm your farm details and accept seller terms.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await onboardingApi.submitFarmer({
        farmName: farmName.trim(),
        farmDescription: farmDescription.trim() || undefined,
        region: region.trim() || undefined,
        woreda: woreda.trim() || undefined,
        kebele: kebele.trim() || undefined,
        farmLatitude: coords.latitude,
        farmLongitude: coords.longitude,
        farmSizeHectares: Number(farmSizeHectares) || 1.0,
        isOrganic,
        expectedProducts: expectedProducts.trim() || undefined,
        identityType,
        identityNumber: identityNumber.trim(),
        identityDocUrl: identityDocUrl || undefined,
        landCertificateUrl: landCertificateUrl || undefined,
        consentedToTerms: true,
      });
      const data = unwrapResponse<AuthTokensPayload>(res);
      if (data) await adoptSession(data);
      router.replace({ pathname: '/(farmer)/dashboard', params: { onboardingSubmitted: '1' } });
    } catch (e: unknown) {
      Alert.alert('Submission failed', getErrorMessage(e, 'Could not submit application.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: theme.background }}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScrollView
        style={[styles.screen, { backgroundColor: theme.background }]}
        contentContainerStyle={[styles.content, { paddingTop: Math.max(insets.top + Spacing.lg, Spacing.xxl) }]}
        keyboardShouldPersistTaps="handled"
      >
        <ScreenHeader title="Farmer Verification" subtitle="Complete your farm & KYC details" />

        <Card>
          <Text style={[styles.section, { color: theme.text }]}>Farm Details</Text>
          <Divider />
          <Input label="Farm / Enterprise Name *" value={farmName} onChangeText={setFarmName} placeholder="e.g. Rift Valley Produce" />
          <Input label="Description" value={farmDescription} onChangeText={setFarmDescription} multiline placeholder="What crops or livestock do you produce?" />
          <Input label="Region" value={region} onChangeText={setRegion} placeholder="Oromia, Amhara, SNNPR…" />
          <Input label="Woreda" value={woreda} onChangeText={setWoreda} placeholder="Local Woreda" />
          <Input label="Kebele" value={kebele} onChangeText={setKebele} placeholder="Local Kebele" />
          <Input label="Farm size (hectares)" value={farmSizeHectares} onChangeText={setFarmSizeHectares} keyboardType="decimal-pad" />
          <Input label="Expected main crops" value={expectedProducts} onChangeText={setExpectedProducts} placeholder="Tomatoes, Teff, Potatoes…" />

          <View style={styles.switchRow}>
            <Text style={[styles.switchLabel, { color: theme.textSecondary }]}>Organic farming practices</Text>
            <Switch value={isOrganic} onValueChange={setIsOrganic} trackColor={{ true: theme.primary }} />
          </View>

          <TouchableOpacity
            style={[styles.pinBtn, { backgroundColor: theme.primaryTint, borderColor: theme.primary + '55' }]}
            onPress={() => setPickerOpen(true)}
          >
            <Ionicons name="location-outline" size={18} color={theme.primary} />
            <Text style={[styles.pinText, { color: theme.primary }]}>
              {coords
                ? `Farm Coordinates: ${coords.latitude.toFixed(5)}, ${coords.longitude.toFixed(5)}`
                : 'Pin Farm Location on Map / GPS *'}
            </Text>
          </TouchableOpacity>
        </Card>

        <Card style={{ marginTop: Spacing.md }}>
          <Text style={[styles.section, { color: theme.text }]}>Identity & KYC Documents</Text>
          <Divider />
          <Text style={[styles.fieldLabel, { color: theme.text }]}>ID Type *</Text>
          <View style={styles.chipRow}>
            {ID_TYPES.map((t) => {
              const active = identityType === t.id;
              return (
                <TouchableOpacity
                  key={t.id}
                  style={[
                    styles.chip,
                    {
                      borderColor: active ? theme.primary : theme.border,
                      backgroundColor: active ? theme.primary : theme.surface,
                    },
                  ]}
                  onPress={() => setIdentityType(t.id)}
                >
                  <Text style={[styles.chipText, { color: active ? theme.primaryOnDarkText : theme.textSecondary }]}>{t.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Input label="Identification Number *" value={identityNumber} onChangeText={setIdentityNumber} placeholder="Enter ID number" />
          <DocumentUploadField label="Government / Kebele ID Photo or PDF" value={identityDocUrl} onUploaded={setIdentityDocUrl} />
          <DocumentUploadField label="Land Holding Certificate (optional)" value={landCertificateUrl} onUploaded={setLandCertificateUrl} />

          <View style={styles.switchRow}>
            <Text style={[styles.switchLabel, { color: theme.textSecondary }]}>I confirm all details are genuine and accept AgriMarket seller terms *</Text>
            <Switch value={consentedToTerms} onValueChange={setConsentedToTerms} trackColor={{ true: theme.primary }} />
          </View>
        </Card>

        <View style={styles.btnStack}>
          <Button title={submitting ? 'Submitting…' : 'Submit Application'} loading={submitting} onPress={() => void submit()} />
          <Button title={savingDraft ? 'Saving…' : 'Save Progress Draft'} variant="outline" loading={savingDraft} onPress={() => void saveDraft()} />
        </View>

        <LocationPickerModal
          visible={pickerOpen}
          title="Pin Permanent Farm Location"
          initialCoords={coords}
          onClose={() => setPickerOpen(false)}
          onSelect={(sel) => {
            setCoords({ latitude: sel.latitude, longitude: sel.longitude });
            setPickerOpen(false);
          }}
        />
        <View style={{ height: 48 }} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: Spacing.lg, paddingTop: Spacing.xxl },
  section: { fontSize: FontSize.md, fontWeight: '800' },
  fieldLabel: { fontSize: FontSize.sm, fontWeight: '600', marginBottom: Spacing.xs },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs, marginBottom: Spacing.md },
  chip: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 8,
    borderRadius: Radius.full,
    borderWidth: 1,
  },
  chipText: { fontSize: FontSize.xs, fontWeight: '700' },
  pinBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.md,
    borderRadius: Radius.lg,
    borderWidth: 1,
    marginTop: Spacing.xs,
  },
  pinText: { fontSize: FontSize.sm, fontWeight: '700', flex: 1 },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
    marginVertical: Spacing.sm,
  },
  switchLabel: { flex: 1, fontSize: FontSize.sm },
  btnStack: { gap: Spacing.sm, marginTop: Spacing.lg },
});
