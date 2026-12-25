import React from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useThemeColors } from '../../constants/theme';
import { FontSize, Radius, Spacing } from '../../constants/theme';

const STEPS = [
  {
    number: '01',
    title: 'Find Products',
    desc: 'Browse and discover seasonal fresh produce directly from nearby verified farmers across Ethiopia.',
    icon: 'search-outline' as const,
  },
  {
    number: '02',
    title: 'Place Order',
    desc: 'Select your preferred harvest, set a custom quantity, and checkout securely with Chapa payment.',
    icon: 'bag-handle-outline' as const,
  },
  {
    number: '03',
    title: 'Track Delivery',
    desc: 'Follow cold-chain logistics in real-time until your order arrives at your doorstep.',
    icon: 'bicycle-outline' as const,
  },
  {
    number: '04',
    title: 'Enjoy Freshness',
    desc: 'Receive farm-fresh harvests and support local Ethiopian farming families directly.',
    icon: 'checkmark-circle-outline' as const,
  },
];

const FEATURES = [
  { icon: 'shield-checkmark-outline' as const, label: 'Verified Farmers', desc: 'Every seller is ID-verified and KYC-approved before listing.' },
  { icon: 'location-outline' as const, label: 'GPS Proximity', desc: 'Products sorted by distance from your location.' },
  { icon: 'cash-outline' as const, label: 'Chapa Payments', desc: 'Secure Ethiopian payment gateway — Telebirr, CBE, and more.' },
  { icon: 'bus-outline' as const, label: 'Intercity Freight', desc: 'Bulk logistics across Ethiopian cities for large orders.' },
];

export default function HowItWorksScreen() {
  const theme = useThemeColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.flex, { backgroundColor: theme.background }]}>
      {/* Header */}
      <View
        style={[
          styles.header,
          {
            backgroundColor: theme.background,
            borderBottomColor: theme.border,
            paddingTop: insets.top + 8,
          },
        ]}
      >
        <TouchableOpacity
          onPress={() => router.back()}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Ionicons name="chevron-back" size={24} color={theme.text} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: theme.text }]}>How It Works</Text>
        <View style={{ width: 32 }} />
      </View>

      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]}
        showsVerticalScrollIndicator={false}
      >
        {/* Intro */}
        <View style={[styles.introBanner, { backgroundColor: theme.isDark ? '#0A2518' : '#065F46' }]}>
          <View style={styles.introIconWrap}>
            <Ionicons name="leaf" size={28} color="#fff" />
          </View>
          <Text style={styles.introTitle}>Simple Steps to Get{'\n'}Fresh Products</Text>
          <Text style={styles.introSub}>
            AgriMarket connects Ethiopian buyers directly with verified farm producers.
          </Text>
        </View>

        {/* Steps */}
        <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>THE PROCESS</Text>
        {STEPS.map((step, idx) => (
          <View
            key={step.number}
            style={[styles.stepCard, { backgroundColor: theme.surface, borderColor: theme.border }]}
          >
            <View style={[styles.stepNumBadge, { backgroundColor: theme.primaryTint }]}>
              <Text style={[styles.stepNum, { color: theme.primary }]}>{step.number}</Text>
            </View>
            <View style={styles.stepConnector}>
              {idx < STEPS.length - 1 && (
                <View style={[styles.connectorLine, { backgroundColor: theme.border }]} />
              )}
            </View>
            <View style={[styles.stepIconWrap, { backgroundColor: theme.primaryTint }]}>
              <Ionicons name={step.icon} size={22} color={theme.primary} />
            </View>
            <View style={styles.stepBody}>
              <Text style={[styles.stepTitle, { color: theme.text }]}>{step.title}</Text>
              <Text style={[styles.stepDesc, { color: theme.textSecondary }]}>{step.desc}</Text>
            </View>
          </View>
        ))}

        {/* Features */}
        <Text style={[styles.sectionLabel, { color: theme.textMuted, marginTop: Spacing.xl }]}>
          WHY AGRIMARKET
        </Text>
        <View style={styles.featuresGrid}>
          {FEATURES.map((f) => (
            <View
              key={f.label}
              style={[styles.featureCard, { backgroundColor: theme.surface, borderColor: theme.border }]}
            >
              <View style={[styles.featureIconWrap, { backgroundColor: theme.primaryTint }]}>
                <Ionicons name={f.icon} size={20} color={theme.primary} />
              </View>
              <Text style={[styles.featureLabel, { color: theme.text }]}>{f.label}</Text>
              <Text style={[styles.featureDesc, { color: theme.textSecondary }]}>{f.desc}</Text>
            </View>
          ))}
        </View>

        {/* CTA */}
        <TouchableOpacity
          style={[styles.cta, { backgroundColor: theme.primary }]}
          onPress={() => router.push('/(buyer)/browse')}
          activeOpacity={0.88}
        >
          <Text style={[styles.ctaText, { color: theme.primaryOnDarkText }]}>
            Start Browsing Fresh Products
          </Text>
          <Ionicons name="arrow-forward" size={18} color={theme.primaryOnDarkText} />
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerTitle: { fontSize: FontSize.lg, fontWeight: '800' },
  content: { paddingHorizontal: Spacing.lg, paddingTop: Spacing.lg },

  introBanner: {
    borderRadius: Radius.xl,
    padding: Spacing.xl,
    marginBottom: Spacing.xl,
    alignItems: 'flex-start',
  },
  introIconWrap: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.md,
  },
  introTitle: { color: '#fff', fontSize: FontSize.xl, fontWeight: '800', marginBottom: 8, lineHeight: 28 },
  introSub: { color: 'rgba(255,255,255,0.78)', fontSize: FontSize.sm, lineHeight: 20 },

  sectionLabel: {
    fontSize: FontSize.xs,
    fontWeight: '800',
    letterSpacing: 1.2,
    marginBottom: Spacing.md,
  },

  stepCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.md,
    padding: Spacing.lg,
    borderRadius: Radius.lg,
    borderWidth: 1,
    marginBottom: Spacing.md,
    position: 'relative',
  },
  stepNumBadge: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  stepNum: { fontSize: FontSize.xs, fontWeight: '900' },
  stepConnector: { position: 'absolute', left: Spacing.lg + 16, top: Spacing.lg + 32, bottom: -Spacing.md, width: 1 },
  connectorLine: { flex: 1, width: 1, alignSelf: 'center' },
  stepIconWrap: {
    width: 40,
    height: 40,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  stepBody: { flex: 1 },
  stepTitle: { fontSize: FontSize.md, fontWeight: '800', marginBottom: 4 },
  stepDesc: { fontSize: FontSize.sm, lineHeight: 20 },

  featuresGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md },
  featureCard: {
    width: '47%',
    borderRadius: Radius.lg,
    borderWidth: 1,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  featureIconWrap: {
    width: 36,
    height: 36,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  featureLabel: { fontSize: FontSize.sm, fontWeight: '800' },
  featureDesc: { fontSize: FontSize.xs + 1, lineHeight: 17 },

  cta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 54,
    borderRadius: Radius.lg,
    marginTop: Spacing.xl,
  },
  ctaText: { fontSize: FontSize.md, fontWeight: '800' },
});
