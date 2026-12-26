import React, { useCallback, useEffect, useState } from 'react';
import {
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { buyerApi } from '../../services/buyerApi';
import { unwrapResponse } from '../../utils/format';
import { ChipOption, ChipSelector } from '../../components/ChipSelector';
import { Button, Card, Divider, Row } from '../../components/ui';
import { FontSize, Radius, Spacing, useThemeColors } from '../../constants/theme';

type LegalTab = 'privacy' | 'terms' | 'about' | 'how-it-works';

const LEGAL_TABS: readonly ChipOption<LegalTab>[] = [
  { value: 'privacy', label: 'Privacy Policy' },
  { value: 'terms', label: 'Terms of Service' },
  { value: 'how-it-works', label: 'How It Works' },
  { value: 'about', label: 'About AgriMarket' },
];

interface PublicOverviewPayload {
  stats?: {
    verifiedFarmersCount?: number;
    activeBuyersCount?: number;
    activeCitiesCount?: number;
    deliverySuccessRatePct?: number | null;
    totalProductsCount?: number;
  };
  cities?: {
    id?: string;
    name: string;
    region?: string;
    activeFarmersCount?: number;
  }[];
}

const PRIVACY_SECTIONS: readonly {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  body: string;
}[] = [
  {
    icon: 'eye-outline',
    title: '1. Information We Collect',
    body: 'AgriMarket collects essential profile details including your full name, phone number, email address, selected role (Customer, Farmer, or Delivery Courier), and registered regional markets to enable transparent farm-to-table commerce and delivery dispatch.',
  },
  {
    icon: 'location-outline',
    title: '2. Location & GPS Privacy',
    body: 'Live GPS coordinates are captured only with explicit device permission and active consent. For couriers, locations match nearby pickup assignments and verify transit progress. You can inspect or revoke location history anytime from Account Settings or Courier Profile.',
  },
  {
    icon: 'lock-closed-outline',
    title: '3. Data Protection & Security',
    body: 'Network traffic uses encrypted TLS transport. Account passwords are salted and hashed with Bcrypt, and sensitive tokens are stored inside hardware-backed device SecureStore whenever available.',
  },
  {
    icon: 'mail-outline',
    title: '4. Data Governance Contact',
    body: 'For privacy inquiries, data export requests, or account deletion reviews, email our compliance desk at privacy@agrimarket.et.',
  },
];

const TERMS_SECTIONS: readonly {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  body: string;
}[] = [
  {
    icon: 'checkmark-circle-outline',
    title: '1. Agricultural Marketplace Participation',
    body: 'AgriMarket connects verified producers, commercial and household buyers, and independent couriers across Ethiopia. All users agree to provide truthful harvest descriptions, accurate quantities, and transparent farm-gate pricing.',
  },
  {
    icon: 'cube-outline',
    title: '2. Delivery Fulfillment & Inspection',
    body: 'Buyers have the right to inspect perishable agricultural produce upon arrival. Cash-on-delivery collections and digital Chapa escrow settlements release only after OTP/handover verification completes.',
  },
  {
    icon: 'warning-outline',
    title: '3. Zero Tolerance & Moderation',
    body: 'Fraudulent listings, off-platform solicitation, unfulfilled dispatches, or harassment of community members may result in immediate account suspension and governance review.',
  },
];

function resolveInitialTab(raw?: string): LegalTab {
  const lower = String(raw || '').toLowerCase();
  if (lower === 'terms' || lower === 'about' || lower === 'how-it-works') return lower;
  return 'privacy';
}

export default function LegalAndAboutScreen() {
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  const router = useRouter();
  const theme = useThemeColors();
  const insets = useSafeAreaInsets();

  const [activeTab, setActiveTab] = useState<LegalTab>(() => resolveInitialTab(tab));
  const [overview, setOverview] = useState<PublicOverviewPayload | null>(null);
  const [overviewOffline, setOverviewOffline] = useState(false);

  useEffect(() => {
    setActiveTab(resolveInitialTab(tab));
  }, [tab]);

  const loadOverview = useCallback(async () => {
    try {
      const res = await buyerApi.publicOverview();
      const data = unwrapResponse<PublicOverviewPayload>(res);
      if (data && (data.stats || Array.isArray(data.cities))) {
        setOverview(data);
        setOverviewOffline(false);
      }
    } catch {
      // Offline-first screen: legal copy still renders seamlessly offline
      setOverviewOffline(true);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  return (
    <ScrollView
      style={[styles.root, { backgroundColor: theme.background }]}
      contentContainerStyle={[
        styles.content,
        {
          paddingTop: Math.max(Spacing.lg, insets.top + Spacing.sm),
          paddingBottom: insets.bottom + 40,
        },
      ]}
    >
      <Row style={{ justifyContent: 'space-between', marginBottom: Spacing.md }}>
        <TouchableOpacity
          onPress={() => router.back()}
          style={[styles.backBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
          accessibilityRole="button"
        >
          <Ionicons name="arrow-back" size={18} color={theme.text} />
          <Text style={[styles.backText, { color: theme.text }]}>Back</Text>
        </TouchableOpacity>

        <View style={[styles.pill, { backgroundColor: theme.primaryTint }]}>
          <Ionicons name="shield-checkmark-outline" size={14} color={theme.primary} />
          <Text style={[styles.pillText, { color: theme.primary }]}>Trust &amp; Legal</Text>
        </View>
      </Row>

      <Text style={[styles.pageTitle, { color: theme.text }]}>AgriMarket Trust &amp; Legal</Text>
      <Text style={[styles.pageSub, { color: theme.textSecondary }]}>
        Policies, platform terms, and Ethiopia regional impact — available even offline.
      </Text>

      <View style={{ marginVertical: Spacing.md }}>
        <ChipSelector options={LEGAL_TABS} value={activeTab} onChange={setActiveTab} />
      </View>

      {activeTab === 'privacy' && (
        <Card>
          <Text style={[styles.cardTitle, { color: theme.text }]}>AgriMarket Privacy Policy</Text>
          <Text style={[styles.effectiveText, { color: theme.textMuted }]}>
            Effective across the Federal Democratic Republic of Ethiopia · Updated October 2026
          </Text>
          <Divider />
          <View style={styles.sectionList}>
            {PRIVACY_SECTIONS.map((section) => (
              <View key={section.title} style={styles.sectionItem}>
                <Row style={{ gap: Spacing.xs }}>
                  <Ionicons name={section.icon} size={17} color={theme.primary} />
                  <Text style={[styles.sectionTitle, { color: theme.text }]}>{section.title}</Text>
                </Row>
                <Text style={[styles.sectionBody, { color: theme.textSecondary }]}>
                  {section.body}
                </Text>
              </View>
            ))}
          </View>
          <Divider />
          <Button
            title="Email privacy@agrimarket.et"
            variant="outline"
            icon="mail-outline"
            onPress={() => {
              void Linking.openURL('mailto:privacy@agrimarket.et');
            }}
          />
        </Card>
      )}

      {activeTab === 'terms' && (
        <Card>
          <Text style={[styles.cardTitle, { color: theme.text }]}>Terms of Service</Text>
          <Text style={[styles.effectiveText, { color: theme.textMuted }]}>
            Platform Agreement &amp; Produce Quality Standards · Effective October 2026
          </Text>
          <Divider />
          <View style={styles.sectionList}>
            {TERMS_SECTIONS.map((section) => (
              <View key={section.title} style={styles.sectionItem}>
                <Row style={{ gap: Spacing.xs }}>
                  <Ionicons name={section.icon} size={17} color={theme.primary} />
                  <Text style={[styles.sectionTitle, { color: theme.text }]}>{section.title}</Text>
                </Row>
                <Text style={[styles.sectionBody, { color: theme.textSecondary }]}>
                  {section.body}
                </Text>
              </View>
            ))}
          </View>
          <Divider />
          <Button
            title="Open Support Center"
            variant="outline"
            icon="help-buoy-outline"
            onPress={() => router.push('/shared/support')}
          />
        </Card>
      )}

      {activeTab === 'how-it-works' && (
        <Card>
          <Text style={[styles.cardTitle, { color: theme.text }]}>How AgriMarket Works</Text>
          <Text style={[styles.effectiveText, { color: theme.textMuted }]}>
            Farm-Direct Ordering, Escrow &amp; Verified Logistics
          </Text>
          <Divider />
          <View style={styles.sectionList}>
            <View style={styles.sectionItem}>
              <Row style={{ gap: Spacing.xs }}>
                <Ionicons name="leaf-outline" size={17} color={theme.primary} />
                <Text style={[styles.sectionTitle, { color: theme.text }]}>
                  1. Browse Verified Ethiopian Farms
                </Text>
              </Row>
              <Text style={[styles.sectionBody, { color: theme.textSecondary }]}>
                Discover seasonal produce listed directly by verified farmers across local markets
                and inter-city trade corridors, with transparent farm-gate prices and live stock levels.
              </Text>
            </View>
            <View style={styles.sectionItem}>
              <Row style={{ gap: Spacing.xs }}>
                <Ionicons name="card-outline" size={17} color={theme.primary} />
                <Text style={[styles.sectionTitle, { color: theme.text }]}>
                  2. Checkout via Chapa or Cash on Delivery
                </Text>
              </Row>
              <Text style={[styles.sectionBody, { color: theme.textSecondary }]}>
                Calculated freight quotes and platform fees appear clearly before placement. Eligible
                local deliveries support Cash on Delivery or instant Chapa settlement, while bulk
                inter-city freight provides end-to-end consolidation and milestone tracking.
              </Text>
            </View>
            <View style={styles.sectionItem}>
              <Row style={{ gap: Spacing.xs }}>
                <Ionicons name="shield-checkmark-outline" size={17} color={theme.primary} />
                <Text style={[styles.sectionTitle, { color: theme.text }]}>
                  3. Track Live &amp; Confirm with 6-Digit OTP
                </Text>
              </Row>
              <Text style={[styles.sectionBody, { color: theme.textSecondary }]}>
                Follow your courier on the live map and inspect produce upon arrival before sharing
                your 6-digit delivery verification PIN to finalize handover and farmer payouts.
              </Text>
            </View>
          </View>
          <Divider />
          <Button
            title="Browse Fresh Produce"
            icon="storefront-outline"
            onPress={() => router.push('/(buyer)/browse')}
          />
        </Card>
      )}

      {activeTab === 'about' && (
        <>
          <Card>
            <Text style={[styles.cardTitle, { color: theme.text }]}>
              Direct Ethiopian Farm-to-Table Trade
            </Text>
            <Divider />
            <Text style={[styles.sectionBody, { color: theme.textSecondary }]}>
              AgriMarket is Ethiopia&apos;s location-aware agricultural marketplace connecting verified
              farmers directly with households, retailers, and restaurants. We replace fragmented
              broker chains with transparent farm-gate pricing, Chapa-verified payments, and tracked
              courier logistics.
            </Text>
          </Card>

          <Card style={{ marginTop: Spacing.md }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Text style={[styles.cardTitle, { color: theme.text }]}>Live Network Reach</Text>
              {overviewOffline ? (
                <Text style={[styles.offlineTag, { color: theme.textMuted }]}>Offline View</Text>
              ) : null}
            </Row>
            <Divider />

            {overview?.stats ? (
              <View style={styles.statsGrid}>
                <StatBox
                  label="Verified Farmers"
                  value={String(overview.stats.verifiedFarmersCount ?? '—')}
                />
                <StatBox
                  label="Active Buyers"
                  value={String(overview.stats.activeBuyersCount ?? '—')}
                />
                <StatBox
                  label="Regional Hubs"
                  value={String(overview.stats.activeCitiesCount ?? '—')}
                />
                <StatBox
                  label="Active Harvests"
                  value={String(overview.stats.totalProductsCount ?? '—')}
                />
              </View>
            ) : (
              <Text style={[styles.sectionBody, { color: theme.textSecondary }]}>
                Live marketplace metrics refresh automatically when connected. Operating across major
                Ethiopian agricultural corridors including Addis Ababa, Adama, Hawassa, Bahir Dar,
                and Dire Dawa.
              </Text>
            )}

            {Array.isArray(overview?.cities) && overview.cities.length > 0 ? (
              <View style={{ marginTop: Spacing.md, gap: Spacing.xs }}>
                <Text style={[styles.sectionTitle, { color: theme.text }]}>Active Trade Hubs</Text>
                {overview.cities.slice(0, 6).map((c, idx) => (
                  <Row key={c.id || `${c.name}-${idx}`} style={{ gap: Spacing.xs }}>
                    <Ionicons name="business-outline" size={14} color={theme.primary} />
                    <Text style={{ fontSize: FontSize.xs, color: theme.textSecondary }}>
                      {c.name}
                      {c.region ? ` (${c.region})` : ''}
                      {typeof c.activeFarmersCount === 'number'
                        ? ` · ${c.activeFarmersCount} farms`
                        : ''}
                    </Text>
                  </Row>
                ))}
              </View>
            ) : null}
          </Card>
        </>
      )}

      <View style={{ height: 48 }} />
    </ScrollView>
  );
}

function StatBox({ label, value }: { label: string; value: string }) {
  const theme = useThemeColors();
  return (
    <View style={[styles.statBox, { backgroundColor: theme.surfaceAlt }]}>
      <Text style={[styles.statValue, { color: theme.primary }]}>{value}</Text>
      <Text style={[styles.statLabel, { color: theme.textSecondary }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { padding: Spacing.lg, paddingTop: Spacing.xl },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: Spacing.md,
    paddingVertical: 8,
    borderRadius: Radius.full,
    borderWidth: 1,
  },
  backText: { fontSize: FontSize.sm, fontWeight: '700' },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: Radius.full,
  },
  pillText: { fontSize: FontSize.xs, fontWeight: '700' },
  pageTitle: { fontSize: FontSize.xl, fontWeight: '800' },
  pageSub: { fontSize: FontSize.xs, marginTop: 4, lineHeight: 18 },
  cardTitle: { fontSize: FontSize.md, fontWeight: '800' },
  effectiveText: { fontSize: FontSize.xs, marginTop: 4 },
  sectionList: { gap: Spacing.md },
  sectionItem: { gap: 4 },
  sectionTitle: { fontSize: FontSize.sm, fontWeight: '800' },
  sectionBody: { fontSize: FontSize.sm, lineHeight: 20 },
  offlineTag: { fontSize: 11, fontWeight: '700' },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  statBox: {
    width: '47%',
    padding: Spacing.md,
    borderRadius: Radius.lg,
    gap: 2,
  },
  statValue: { fontSize: FontSize.lg, fontWeight: '800' },
  statLabel: { fontSize: FontSize.xs, fontWeight: '600' },
});
