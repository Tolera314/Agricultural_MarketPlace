import React, { useCallback, useState } from 'react';
import { Alert, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../../contexts/AuthContext';
import { buyerApi } from '../../../services/buyerApi';
import { messageApi } from '../../../services/messageApi';
import { useAsyncResource } from '../../../hooks/useAsyncResource';
import { getErrorMessage, unwrapResponse } from '../../../utils/format';
import { Avatar, Button, ErrorView, LoadingView, StatusBadge } from '../../../components/ui';
import { ProductCard } from '../../../components/cards';
import { Colors, FontSize, Radius, Spacing } from '../../../constants/theme';
import { FarmerDetailResponse, FarmerSummary, ProductListing } from '../../../types';

interface FarmerPageData {
  farmer: FarmerSummary;
  products: ProductListing[];
}

export default function FarmerDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { isAuthenticated, user } = useAuth();
  const [messaging, setMessaging] = useState(false);

  const fetchFarmer = useCallback(async (): Promise<FarmerPageData> => {
    const res = await buyerApi.farmerProfile(id);
    const d = unwrapResponse<FarmerDetailResponse | FarmerSummary>(res);
    if (d && 'farmer' in d && d.farmer) {
      return {
        farmer: d.farmer,
        products: d.products || d.listings || [],
      };
    }
    return {
      farmer: (d as FarmerSummary) ?? { id },
      products: [],
    };
  }, [id]);

  const { data, setData, loading, refreshing, error, reload, refresh } = useAsyncResource(
    fetchFarmer,
    'Failed to load farmer.'
  );

  if (loading && !data) return <LoadingView label="Loading farmer…" />;
  if (error || !data?.farmer) return <ErrorView message={error || 'Farmer not found.'} onRetry={reload} />;

  const { farmer, products } = data;
  const farmerUserId = farmer.userId || farmer.id;
  const isOwn = user?.id === farmerUserId;
  const effectiveRating = farmer.averageRating ?? farmer.rating ?? null;
  const hasRatings = effectiveRating != null && effectiveRating > 0 && (farmer.reviewsCount ?? 1) > 0;

  const toggleSave = async () => {
    if (!isAuthenticated) {
      Alert.alert('Sign in', 'Sign in to save farmers.');
      return;
    }
    try {
      await buyerApi.toggleSavedFarmer(farmerUserId);
      setData((prev) =>
        prev ? { ...prev, farmer: { ...prev.farmer, isSaved: !prev.farmer.isSaved } } : prev
      );
    } catch (e: unknown) {
      Alert.alert('Error', getErrorMessage(e, 'Could not update.'));
    }
  };

  const message = async () => {
    if (!isAuthenticated) {
      Alert.alert('Sign in', 'Sign in to message farmers.');
      return;
    }
    setMessaging(true);
    try {
      const res = await messageApi.startConversation(farmerUserId);
      const conv = unwrapResponse<{ id?: string; conversationId?: string }>(res);
      const convId = conv?.id || conv?.conversationId;
      if (convId) router.push({ pathname: '/shared/messages/[id]', params: { id: convId } });
    } catch (e: unknown) {
      Alert.alert('Error', getErrorMessage(e, 'Could not start conversation.'));
    } finally {
      setMessaging(false);
    }
  };

  return (
    <View style={styles.screen}>
      <ScrollView
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={Colors.primary} />}
      >
        <View style={styles.header}>
          <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
            <Ionicons name="arrow-back" size={20} color={Colors.text} />
          </TouchableOpacity>
          {!isOwn ? (
            <TouchableOpacity style={styles.saveBtn} onPress={toggleSave}>
              <Ionicons name={farmer.isSaved ? 'heart' : 'heart-outline'} size={18} color={farmer.isSaved ? Colors.danger : Colors.text} />
            </TouchableOpacity>
          ) : null}
        </View>

        <View style={styles.profileCard}>
          <Avatar uri={farmer.avatarUrl} name={farmer.name || farmer.farmName} size={72} />
          <Text style={styles.name}>{farmer.name || farmer.fullName || farmer.farmName || 'Farmer'}</Text>
          {farmer.farmName && farmer.name ? <Text style={styles.farm}>{farmer.farmName}</Text> : null}
          <View style={styles.ratingRow}>
            <Ionicons
              name="star"
              size={14}
              color={hasRatings ? Colors.gold : Colors.textMuted}
            />
            {hasRatings ? (
              <>
                <Text style={styles.rating}>{Number(effectiveRating).toFixed(1)}</Text>
                {farmer.reviewsCount != null ? <Text style={styles.reviews}>({farmer.reviewsCount} reviews)</Text> : null}
              </>
            ) : (
              <Text style={styles.reviews}>No ratings yet</Text>
            )}
            <StatusBadge status={farmer.verificationStatus || (farmer.isVerified ? 'VERIFIED' : 'PENDING')} />
          </View>
          {farmer.locationName ? (
            <View style={styles.metaRow}>
              <Ionicons name="location-outline" size={13} color={Colors.textMuted} />
              <Text style={styles.meta}>{farmer.locationName}{farmer.distanceDisplay ? ` · ${farmer.distanceDisplay}` : ''}</Text>
            </View>
          ) : null}
          {farmer.productsSummary ? <Text style={styles.summary}>{farmer.productsSummary}</Text> : null}
          {farmer.bio || farmer.description ? <Text style={styles.desc}>{farmer.bio || farmer.description}</Text> : null}
        </View>

        {!isOwn && (
          <View style={styles.actionsRow}>
            <Button title={messaging ? 'Opening…' : 'Message Farmer'} icon="chatbubble-ellipses-outline" onPress={message} loading={messaging} style={{ flex: 1 }} />
          </View>
        )}

        <Text style={styles.sectionTitle}>Products ({products.length})</Text>
        {products.length === 0 ? (
          <Text style={styles.muted}>No active products listed.</Text>
        ) : (
          <View style={styles.grid}>
            {products.map((p) => (
              <ProductCard
                key={p.id}
                product={p}
                showFarmer={false}
                onPress={() => router.push({ pathname: '/shared/product/[id]', params: { id: p.id } })}
                onFavorite={
                  isAuthenticated
                    ? async () => {
                        try {
                          await buyerApi.toggleFavorite(p.id);
                          reload();
                        } catch {}
                      }
                    : undefined
                }
              />
            ))}
          </View>
        )}
        <View style={{ height: 40 }} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  header: { flexDirection: 'row', justifyContent: 'space-between', padding: Spacing.lg },
  backBtn: { width: 38, height: 38, borderRadius: Radius.full, backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border, alignItems: 'center', justifyContent: 'center' },
  saveBtn: { width: 38, height: 38, borderRadius: Radius.full, backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border, alignItems: 'center', justifyContent: 'center' },
  profileCard: { alignItems: 'center', paddingHorizontal: Spacing.lg, marginBottom: Spacing.lg },
  name: { fontSize: FontSize.xl, fontWeight: '800', color: Colors.text, marginTop: Spacing.md },
  farm: { fontSize: FontSize.sm, color: Colors.primary, fontWeight: '700' },
  ratingRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: Spacing.sm },
  rating: { fontSize: FontSize.sm, fontWeight: '700', color: Colors.text },
  reviews: { fontSize: FontSize.xs, color: Colors.textMuted },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: Spacing.xs },
  meta: { fontSize: FontSize.xs, color: Colors.textSecondary },
  summary: { fontSize: FontSize.sm, color: Colors.textSecondary, textAlign: 'center', marginTop: Spacing.md },
  desc: { fontSize: FontSize.sm, color: Colors.textSecondary, textAlign: 'center', marginTop: Spacing.sm, lineHeight: 20, paddingHorizontal: Spacing.lg },
  actionsRow: { paddingHorizontal: Spacing.lg, marginBottom: Spacing.lg },
  sectionTitle: { fontSize: FontSize.lg, fontWeight: '800', color: Colors.text, paddingHorizontal: Spacing.lg, marginBottom: Spacing.md },
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: Spacing.lg, gap: Spacing.md },
  muted: { fontSize: FontSize.sm, color: Colors.textMuted, paddingHorizontal: Spacing.lg },
});
