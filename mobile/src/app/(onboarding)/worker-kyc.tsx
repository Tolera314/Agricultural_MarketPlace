import React, { useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../contexts/AuthContext';
import { onboardingApi } from '../../services/onboardingApi';
import { getErrorMessage, unwrapResponse } from '../../utils/format';
import { Button, Card, Divider, Input, ScreenHeader } from '../../components/ui';
import { DocumentUploadField } from '../../components/onboarding/DocumentUploadField';
import { FontSize, Radius, Spacing, useThemeColors } from '../../constants/theme';
import { AuthTokensPayload, OnboardingVehicleType } from '../../types';

const VEHICLES: { id: OnboardingVehicleType; label: string }[] = [
  { id: 'BICYCLE', label: 'Bicycle' },
  { id: 'MOTORCYCLE', label: 'Motorcycle' },
  { id: 'THREE_WHEELER', label: 'Three-Wheeler' },
  { id: 'PICKUP_TRUCK', label: 'Pickup Truck' },
  { id: 'TRUCK', label: 'Truck (Intercity)' },
];

const ID_TYPES = [
  { id: 'KEBELE_ID', label: 'Kebele ID' },
  { id: 'NATIONAL_ID', label: 'National ID' },
  { id: 'DRIVER_LICENSE', label: 'Driver License' },
  { id: 'PASSPORT', label: 'Passport' },
] as const;

export default function WorkerKycScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = useThemeColors();
  const { adoptSession } = useAuth();

  const [vehicleType, setVehicleType] = useState<OnboardingVehicleType>('MOTORCYCLE');
  const [vehiclePlate, setVehiclePlate] = useState('');
  const [vehicleCapacityKg, setVehicleCapacityKg] = useState('150');
  const [hasRefrigeration, setHasRefrigeration] = useState(false);
  const [operatingCity, setOperatingCity] = useState('Addis Ababa');

  const [identityType, setIdentityType] = useState<'KEBELE_ID' | 'NATIONAL_ID' | 'DRIVER_LICENSE' | 'PASSPORT'>('KEBELE_ID');
  const [identityNumber, setIdentityNumber] = useState('');
  const [identityDocUrl, setIdentityDocUrl] = useState('');
  const [driverLicenseNumber, setDriverLicenseNumber] = useState('');
  const [driverLicenseDocUrl, setDriverLicenseDocUrl] = useState('');

  const [locationConsent, setLocationConsent] = useState(true);
  const [consentedToTerms, setConsentedToTerms] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    onboardingApi
      .getStatus()
      .then((res) => {
        if (!active) return;
        const st = unwrapResponse<{ onboardingStatus?: string }>(res);
        if (st?.onboardingStatus === 'COMPLETED') {
          router.replace('/(driver)/dashboard');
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
        if (typeof d.vehiclePlate === 'string') setVehiclePlate(d.vehiclePlate);
        if (typeof d.operatingCity === 'string') setOperatingCity(d.operatingCity);
        if (typeof d.identityNumber === 'string') setIdentityNumber(d.identityNumber);
        if (typeof d.driverLicenseNumber === 'string') setDriverLicenseNumber(d.driverLicenseNumber);
        if (typeof d.identityDocUrl === 'string') setIdentityDocUrl(d.identityDocUrl);
        if (typeof d.driverLicenseDocUrl === 'string') setDriverLicenseDocUrl(d.driverLicenseDocUrl);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const isMotorized = ['MOTORCYCLE', 'THREE_WHEELER', 'PICKUP_TRUCK', 'TRUCK'].includes(vehicleType);

  const saveDraft = async () => {
    setSavingDraft(true);
    try {
      await onboardingApi.saveDraft({
        vehicleType,
        vehiclePlate,
        vehicleCapacityKg,
        operatingCity,
        identityType,
        identityNumber,
        identityDocUrl,
        driverLicenseNumber,
        driverLicenseDocUrl,
      });
      Alert.alert('Draft saved', 'Your progress has been saved.');
    } catch (e: unknown) {
      Alert.alert('Save failed', getErrorMessage(e, 'Could not save draft.'));
    } finally {
      setSavingDraft(false);
    }
  };

  const submit = async () => {
    if (isMotorized && vehiclePlate.trim().length < 3) {
      Alert.alert('Plate required', 'Enter your vehicle license plate number.');
      return;
    }
    if (isMotorized && !driverLicenseNumber.trim()) {
      Alert.alert('License required', 'Enter your driver license number.');
      return;
    }
    if (!identityNumber.trim()) {
      Alert.alert('ID required', 'Enter your identification number.');
      return;
    }
    if (!locationConsent) {
      Alert.alert('Location consent required', 'Delivery workers must allow GPS location matching.');
      return;
    }
    if (!consentedToTerms) {
      Alert.alert('Terms required', 'Please accept the delivery fleet agreement.');
      return;
    }

    setSubmitting(true);
    try {
      const cap = Number(vehicleCapacityKg);
      const res = await onboardingApi.submitWorker({
        vehicleType,
        vehiclePlate: vehiclePlate.trim() || undefined,
        vehicleCapacityKg: Number.isFinite(cap) && cap > 0 ? cap : undefined,
        hasRefrigeration: vehicleType === 'TRUCK' ? hasRefrigeration : false,
        operatingCity: operatingCity.trim() || 'Addis Ababa',
        operatingCities: operatingCity.trim() ? [operatingCity.trim()] : ['Addis Ababa'],
        identityType,
        identityNumber: identityNumber.trim(),
        identityDocUrl: identityDocUrl || undefined,
        driverLicenseNumber: driverLicenseNumber.trim() || undefined,
        driverLicenseDocUrl: driverLicenseDocUrl || undefined,
        locationConsent: true,
        consentedToTerms: true,
      });
      const data = unwrapResponse<AuthTokensPayload>(res);
      if (data) await adoptSession(data);
      router.replace({ pathname: '/(driver)/dashboard', params: { onboardingSubmitted: '1' } });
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
        <ScreenHeader title="Delivery Fleet KYC" subtitle="Configure your vehicle & verification documents" />

        <Card>
          <Text style={[styles.section, { color: theme.text }]}>Vehicle & Capacity</Text>
          <Divider />
          <Text style={[styles.fieldLabel, { color: theme.text }]}>Transport Method *</Text>
          <View style={styles.chipRow}>
            {VEHICLES.map((v) => {
              const active = vehicleType === v.id;
              return (
                <TouchableOpacity
                  key={v.id}
                  style={[
                    styles.chip,
                    {
                      borderColor: active ? theme.primary : theme.border,
                      backgroundColor: active ? theme.primary : theme.surface,
                    },
                  ]}
                  onPress={() => setVehicleType(v.id)}
                >
                  <Text style={[styles.chipText, { color: active ? theme.primaryOnDarkText : theme.textSecondary }]}>{v.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {isMotorized && (
            <Input label="Vehicle Plate Number *" value={vehiclePlate} onChangeText={setVehiclePlate} placeholder="e.g. 3-12345 AA" />
          )}
          <Input label="Max Cargo Capacity (kg)" value={vehicleCapacityKg} onChangeText={setVehicleCapacityKg} keyboardType="numeric" />
          <Input label="Primary Operating City" value={operatingCity} onChangeText={setOperatingCity} placeholder="Addis Ababa" />
          {vehicleType === 'TRUCK' && (
            <View style={styles.switchRow}>
              <Text style={[styles.switchLabel, { color: theme.textSecondary }]}>Refrigerated / cold-chain equipped</Text>
              <Switch value={hasRefrigeration} onValueChange={setHasRefrigeration} trackColor={{ true: theme.primary }} />
            </View>
          )}
        </Card>

        <Card style={{ marginTop: Spacing.md }}>
          <Text style={[styles.section, { color: theme.text }]}>Identity & License KYC</Text>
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
          <DocumentUploadField label="Government / Kebele ID Document" value={identityDocUrl} onUploaded={setIdentityDocUrl} />

          {isMotorized && (
            <>
              <Input label="Driver License Number *" value={driverLicenseNumber} onChangeText={setDriverLicenseNumber} placeholder="Enter license number" />
              <DocumentUploadField label="Driver License Document" value={driverLicenseDocUrl} onUploaded={setDriverLicenseDocUrl} />
            </>
          )}

          <View style={styles.switchRow}>
            <Text style={[styles.switchLabel, { color: theme.textSecondary }]}>I consent to share live GPS location while on active deliveries *</Text>
            <Switch value={locationConsent} onValueChange={setLocationConsent} trackColor={{ true: theme.primary }} />
          </View>
          <View style={styles.switchRow}>
            <Text style={[styles.switchLabel, { color: theme.textSecondary }]}>I confirm all details are accurate and accept driver terms *</Text>
            <Switch value={consentedToTerms} onValueChange={setConsentedToTerms} trackColor={{ true: theme.primary }} />
          </View>
        </Card>

        <View style={styles.btnStack}>
          <Button title={submitting ? 'Submitting…' : 'Submit Fleet Application'} loading={submitting} onPress={() => void submit()} />
          <Button title={savingDraft ? 'Saving…' : 'Save Draft'} variant="outline" loading={savingDraft} onPress={() => void saveDraft()} />
        </View>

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
