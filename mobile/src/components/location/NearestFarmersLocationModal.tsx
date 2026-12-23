import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { buyerApi } from '../../services/buyerApi';
import { extractList } from '../../utils/format';
import { Avatar } from '../ui';
import { FontSize, Radius, Spacing, useThemeColors } from '../../constants/theme';
import { FarmerSummary } from '../../types';
import type { MobileCoords, MobileLocationPermissionState } from '../../hooks/useAutoLocationDiscovery';

function formatRangeBandKm(distanceKm?: number | null, explicitRange?: string | null): string {
  if (explicitRange && /\d+\s*[–-]\s*\d+\s*km/i.test(explicitRange)) return explicitRange;
  if (typeof distanceKm !== 'number' || !Number.isFinite(distanceKm) || distanceKm < 0) {
    return 'Nearby';
  }
  if (distanceKm < 1) return '0–1 km';
  if (distanceKm < 2) return '1–2 km';
  if (distanceKm < 5) return '2–5 km';
  if (distanceKm < 10) return '5–10 km';
  if (distanceKm < 25) return '10–25 km';
  if (distanceKm < 50) return '25–50 km';
  if (distanceKm < 100) return '50–100 km';
  const bandStart = Math.floor(distanceKm / 50) * 50;
  return `${bandStart}–${bandStart + 50} km`;
}

export interface NearestFarmersLocationModalProps {
  gps: MobileCoords | null;
  permissionStatus: MobileLocationPermissionState;
  canAskAgain?: boolean;
  requesting?: boolean;
  errorMessage?: string | null;
  enablePromptOpen: boolean;
  nearestPopupOpen: boolean;
  onEnableLocation: () => void;
  onDismissEnablePrompt: () => void;
  onCloseNearestPopup: () => void;
  onBrowseAllFarmers?: () => void;
  onBrowseNearestProducts?: () => void;
}

export function NearestFarmersLocationModal({
  gps,
  permissionStatus,
  canAskAgain = true,
  requesting = false,
  errorMessage,
  enablePromptOpen,
  nearestPopupOpen,
  onEnableLocation,
  onDismissEnablePrompt,
  onCloseNearestPopup,
  onBrowseAllFarmers,
  onBrowseNearestProducts,
}: NearestFarmersLocationModalProps) {
  const theme = useThemeColors();
  const router = useRouter();
  const [farmers, setFarmers] = useState<FarmerSummary[]>([]);
  const [loadingFarmers, setLoadingFarmers] = useState(false);

  useEffect(() => {
    if (!gps || !nearestPopupOpen) return;
    let active = true;
    setLoadingFarmers(true);
    buyerApi
      .farmers(gps.latitude, gps.longitude)
      .then((res) => {
        if (!active) return;
        setFarmers(extractList<FarmerSummary>(res, 'farmers').slice(0, 3));
      })
      .catch(() => {
        if (active) setFarmers([]);
      })
      .finally(() => {
        if (active) setLoadingFarmers(false);
      });
    return () => {
      active = false;
    };
  }, [gps, nearestPopupOpen]);

  const showEnableModal = enablePromptOpen && !gps;
  const showNearestModal = nearestPopupOpen && Boolean(gps);
  const visible = showEnableModal || showNearestModal;

  if (!visible) return null;

  const isDenied = permissionStatus === 'denied';

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={showEnableModal ? onDismissEnablePrompt : onCloseNearestPopup}>
      <View style={styles.backdrop}>
        <View
          style={[
            styles.card,
            { backgroundColor: theme.surface, borderColor: theme.borderStrong },
          ]}
        >
          <View style={[styles.header, { backgroundColor: '#075C3B' }]}>
            <View style={styles.headerIconBox}>
              <Ionicons
                name={showEnableModal ? 'compass-outline' : 'location'}
                size={20}
                color="#6EE7B7"
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.headerTitle}>
                {showEnableModal ? 'Enable Your Location' : 'Nearest Verified Farmers'}
              </Text>
              <Text style={styles.headerSub}>
                {showEnableModal
                  ? 'Find nearest farmers & faster delivery'
                  : 'Ranked closest to your GPS position'}
              </Text>
            </View>
            <TouchableOpacity
              onPress={showEnableModal ? onDismissEnablePrompt : onCloseNearestPopup}
              style={styles.closeBtn}
              hitSlop={8}
            >
              <Ionicons name="close" size={18} color="#FFFFFF" />
            </TouchableOpacity>
          </View>

          {showEnableModal ? (
            <View style={styles.body}>
              <Text style={[styles.description, { color: theme.textSecondary }]}>
                AgriMarket checks your current location to pop up the closest verified farmers, calculate distance bands, and dispatch nearby delivery riders.
              </Text>

              <View style={styles.bulletRow}>
                <Ionicons name="leaf-outline" size={16} color={theme.primary} />
                <Text style={[styles.bulletText, { color: theme.text }]}>
                  Automatically see verified farmers &amp; fresh produce closest to you.
                </Text>
              </View>
              <View style={styles.bulletRow}>
                <Ionicons name="bicycle-outline" size={16} color={theme.primary} />
                <Text style={[styles.bulletText, { color: theme.text }]}>
                  Check approximate delivery ranges and match the closest courier.
                </Text>
              </View>

              {(isDenied || errorMessage) && (
                <View style={styles.warnBox}>
                  <Ionicons name="warning-outline" size={16} color="#92400E" />
                  <Text style={styles.warnText}>
                    {errorMessage ||
                      'Location access is disabled on this device. Please allow location to find nearest farms.'}
                  </Text>
                </View>
              )}

              <View style={styles.actionsRow}>
                <TouchableOpacity
                  onPress={onDismissEnablePrompt}
                  style={[styles.secondaryBtn, { borderColor: theme.borderStrong }]}
                >
                  <Text style={[styles.secondaryBtnText, { color: theme.textSecondary }]}>Not Now</Text>
                </TouchableOpacity>

                {isDenied && !canAskAgain ? (
                  <TouchableOpacity
                    onPress={() => void Linking.openSettings()}
                    style={[styles.primaryBtn, { backgroundColor: theme.primary }]}
                  >
                    <Ionicons name="settings-outline" size={15} color={theme.primaryOnDarkText} />
                    <Text style={[styles.primaryBtnText, { color: theme.primaryOnDarkText }]}>
                      Open Settings
                    </Text>
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity
                    onPress={onEnableLocation}
                    disabled={requesting}
                    style={[styles.primaryBtn, { backgroundColor: theme.primary, opacity: requesting ? 0.7 : 1 }]}
                  >
                    {requesting ? (
                      <ActivityIndicator size="small" color={theme.primaryOnDarkText} />
                    ) : (
                      <Ionicons name="navigate" size={15} color={theme.primaryOnDarkText} />
                    )}
                    <Text style={[styles.primaryBtnText, { color: theme.primaryOnDarkText }]}>
                      {requesting ? 'Locating...' : isDenied ? 'Retry Location' : 'Enable Location'}
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>
          ) : (
            <>
              <ScrollView style={styles.farmersList} contentContainerStyle={{ padding: Spacing.lg, gap: Spacing.sm }}>
                {loadingFarmers ? (
                  <View style={styles.centerBox}>
                    <ActivityIndicator size="small" color={theme.primary} />
                    <Text style={[styles.mutedCenter, { color: theme.textSecondary }]}>
                      Checking nearest verified farmers &amp; delivery coverage...
                    </Text>
                  </View>
                ) : farmers.length === 0 ? (
                  <Text style={[styles.mutedCenter, { color: theme.textSecondary, paddingVertical: Spacing.xl }]}>
                    No verified farmers were found near your current area yet.
                  </Text>
                ) : (
                  farmers.map((f) => {
                    const fid = f.id || f.userId || '';
                    const farmTitle = f.farmName || f.fullName || f.name || 'Verified Farm';
                    const range = formatRangeBandKm(f.distanceKm, f.distanceRangeDisplay);
                    const avgRating = f.averageRating ?? f.rating ?? 0;
                    const revCount = f.reviewsCount ?? 0;
                    return (
                      <TouchableOpacity
                        key={fid || farmTitle}
                        activeOpacity={0.85}
                        onPress={() => {
                          onCloseNearestPopup();
                          if (fid) {
                            router.push({ pathname: '/shared/farmer/[id]', params: { id: fid } });
                          }
                        }}
                        style={[
                          styles.farmerItem,
                          { backgroundColor: theme.background, borderColor: theme.border },
                        ]}
                      >
                        <Avatar uri={f.avatarUrl} name={farmTitle} size={42} />
                        <View style={{ flex: 1, marginLeft: Spacing.md }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                            <Text style={[styles.farmerName, { color: theme.text }]} numberOfLines={1}>
                              {farmTitle}
                            </Text>
                            <Ionicons name="shield-checkmark" size={14} color={theme.primary} />
                          </View>
                          <Text style={[styles.farmerMeta, { color: theme.primary }]} numberOfLines={1}>
                            {range} · {f.locationName || 'Ethiopia'}
                          </Text>
                          <Text style={[styles.farmerSub, { color: theme.textSecondary }]} numberOfLines={1}>
                            {revCount > 0 ? `★ ${Number(avgRating).toFixed(1)} (${revCount})` : 'No ratings yet'}
                            {f.priceRangeDisplay ? ` · ${f.priceRangeDisplay}` : ''}
                          </Text>
                        </View>
                        <View style={[styles.openBadge, { borderColor: theme.primary }]}>
                          <Text style={[styles.openBadgeText, { color: theme.primary }]}>Open</Text>
                        </View>
                      </TouchableOpacity>
                    );
                  })
                )}
              </ScrollView>

              <View style={[styles.footerActions, { borderTopColor: theme.border, backgroundColor: theme.surfaceAlt }]}>
                <TouchableOpacity
                  onPress={() => {
                    onCloseNearestPopup();
                    if (onBrowseAllFarmers) onBrowseAllFarmers();
                    else router.push('/shared/farmers');
                  }}
                  style={[styles.secondaryBtn, { borderColor: theme.primary }]}
                >
                  <Text style={[styles.secondaryBtnText, { color: theme.primary }]}>All Farmers</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => {
                    onCloseNearestPopup();
                    if (onBrowseNearestProducts) onBrowseNearestProducts();
                    else router.push('/(buyer)/browse');
                  }}
                  style={[styles.primaryBtn, { backgroundColor: theme.primary }]}
                >
                  <Text style={[styles.primaryBtnText, { color: theme.primaryOnDarkText }]}>
                    Shop Nearest
                  </Text>
                  <Ionicons name="arrow-forward" size={14} color={theme.primaryOnDarkText} />
                </TouchableOpacity>
              </View>
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.lg,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    borderRadius: Radius.xxl,
    borderWidth: 1,
    overflow: 'hidden',
    maxHeight: '85%',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
  },
  headerIconBox: {
    width: 36,
    height: 36,
    borderRadius: Radius.md,
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { color: '#FFFFFF', fontSize: FontSize.md, fontWeight: '800' },
  headerSub: { color: '#D1FAE5', fontSize: FontSize.xs, marginTop: 1 },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: Radius.full,
    backgroundColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { padding: Spacing.lg, gap: Spacing.md },
  description: { fontSize: FontSize.sm, lineHeight: 20 },
  bulletRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  bulletText: { flex: 1, fontSize: FontSize.xs, fontWeight: '600', lineHeight: 17 },
  warnBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: '#FEF3C7',
    borderColor: '#FDE68A',
    borderWidth: 1,
    borderRadius: Radius.lg,
    padding: Spacing.sm,
  },
  warnText: { flex: 1, fontSize: FontSize.xs, color: '#92400E', fontWeight: '600' },
  actionsRow: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.xs },
  secondaryBtn: {
    paddingHorizontal: Spacing.lg,
    paddingVertical: 11,
    borderRadius: Radius.full,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: { fontSize: FontSize.xs, fontWeight: '800' },
  primaryBtn: {
    flex: 1,
    paddingHorizontal: Spacing.lg,
    paddingVertical: 11,
    borderRadius: Radius.full,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  primaryBtnText: { fontSize: FontSize.xs, fontWeight: '800' },
  farmersList: { maxHeight: 320 },
  centerBox: { paddingVertical: Spacing.xl, alignItems: 'center', gap: Spacing.sm },
  mutedCenter: { fontSize: FontSize.xs, textAlign: 'center' },
  farmerItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: Spacing.md,
    borderRadius: Radius.xl,
    borderWidth: 1,
  },
  farmerName: { fontSize: FontSize.sm, fontWeight: '800' },
  farmerMeta: { fontSize: FontSize.xs, fontWeight: '700', marginTop: 2 },
  farmerSub: { fontSize: FontSize.xs, marginTop: 2 },
  openBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radius.full,
    borderWidth: 1,
    marginLeft: Spacing.sm,
  },
  openBadgeText: { fontSize: 11, fontWeight: '800' },
  footerActions: {
    flexDirection: 'row',
    gap: Spacing.sm,
    padding: Spacing.md,
    borderTopWidth: 1,
  },
});
