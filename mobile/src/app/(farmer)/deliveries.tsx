import React, { useCallback, useState } from 'react';
import { Linking, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useToast } from '../../contexts/ToastContext';
import { useAsyncResource } from '../../hooks/useAsyncResource';
import { farmerApi } from '../../services/farmerApi';
import { logisticsApi } from '../../services/logisticsApi';
import { extractList, getErrorMessage } from '../../utils/format';
import { BottomSheetModal } from '../../components/BottomSheetModal';
import { ChipSelector } from '../../components/ChipSelector';
import { StatCard } from '../../components/cards';
import { GateHandoverModal } from '../../components/farmer/GateHandoverModal';
import { LiveTrackingMap } from '../../components/map/LiveTrackingMap';
import { Button, Card, EmptyState, ErrorView, LoadingView, ScreenHeader, StatusBadge } from '../../components/ui';
import { FontSize, Radius, Spacing, useThemeColors } from '../../constants/theme';
import { FarmerLocalDelivery, IntercityShipmentPickup } from '../../types';

type DeliveryTab = 'local' | 'freight';

interface FarmerDeliveriesPayload {
  local: FarmerLocalDelivery[];
  freight: IntercityShipmentPickup[];
}

export default function FarmerDeliveriesScreen() {
  const theme = useThemeColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { showToast } = useToast();

  const [tab, setTab] = useState<DeliveryTab>('local');
  const [liveMapTarget, setLiveMapTarget] = useState<FarmerLocalDelivery | null>(null);
  const [handoverTarget, setHandoverTarget] = useState<IntercityShipmentPickup | null>(null);
  const [confirmingOrderId, setConfirmingOrderId] = useState<string | null>(null);

  const fetchAll = useCallback(async (): Promise<FarmerDeliveriesPayload> => {
    const [localRes, freightRes] = await Promise.all([
      farmerApi.deliveries().catch(() => null),
      logisticsApi.getFarmerOrders().catch(() => null),
    ]);
    return {
      local: extractList<FarmerLocalDelivery>(localRes, 'deliveries', 'jobs'),
      freight: extractList<IntercityShipmentPickup>(freightRes, 'pickups', 'orders'),
    };
  }, []);

  const { data, loading, refreshing, error, reload, refresh } = useAsyncResource(
    fetchAll,
    'Failed to load farm deliveries.'
  );

  if (loading && !data) return <LoadingView label="Loading deliveries & freight…" />;
  if (error && !data) return <ErrorView message={error} onRetry={reload} />;

  const localList = data?.local ?? [];
  const freightList = data?.freight ?? [];
  const activeLocal = localList.filter((d) =>
    ['ASSIGNED', 'HEADING_TO_PICKUP', 'PICKED_UP', 'EN_ROUTE'].includes(
      String(d.status || '').toUpperCase()
    )
  ).length;
  const pendingFreight = freightList.filter((p) => !p.farmerConfirmed).length;

  const dial = (phone: string) => {
    void Linking.openURL(`tel:${phone.replace(/\s+/g, '')}`).catch(() => {
      showToast(`Dial ${phone} from your phone app.`, 'info');
    });
  };

  const handleConfirmAvailability = async (orderId: string) => {
    setConfirmingOrderId(orderId);
    try {
      await logisticsApi.confirmFarmerAvailability(orderId);
      showToast('Harvest availability confirmed for carrier pickup.', 'success');
      reload();
    } catch (e) {
      showToast(getErrorMessage(e, 'Could not confirm harvest availability.'), 'error');
    } finally {
      setConfirmingOrderId(null);
    }
  };

  const tabs: readonly { value: DeliveryTab; label: string }[] = [
    { value: 'local', label: `Local Couriers (${localList.length})` },
    { value: 'freight', label: `Inter-City Freight (${freightList.length})` },
  ];

  return (
    <ScrollView
      style={[styles.screen, { backgroundColor: theme.background }]}
      contentContainerStyle={[
        styles.content,
        {
          paddingTop: Math.max(Spacing.lg, insets.top + Spacing.sm),
          paddingBottom: insets.bottom + 80,
        },
      ]}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={theme.primary} />
      }
    >
      <ScreenHeader
        title="Deliveries & Freight"
        subtitle="Track incoming couriers & confirm bulk truck gate handovers"
        right={
          <TouchableOpacity
            onPress={() => router.back()}
            style={[styles.backBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
          >
            <Ionicons name="arrow-back" size={18} color={theme.text} />
          </TouchableOpacity>
        }
      />

      <View style={styles.statsRow}>
        <StatCard label="Active Couriers" value={activeLocal} icon="bicycle" />
        <StatCard
          label="Pending Gate"
          value={pendingFreight}
          icon="bus"
          tint={theme.warningBg}
        />
      </View>

      <View style={{ marginBottom: Spacing.md }}>
        <ChipSelector options={tabs} value={tab} onChange={setTab} horizontal />
      </View>

      {tab === 'local' && (
        <View style={styles.listGap}>
          {localList.length === 0 ? (
            <EmptyState
              icon="bicycle-outline"
              title="No local couriers yet"
              subtitle="When nearby orders are dispatched, approaching couriers appear here."
            />
          ) : (
            localList.map((d) => {
              const delivered = String(d.status || '').toUpperCase() === 'DELIVERED';
              return (
                <Card key={d.id} style={styles.itemCard}>
                  <View style={styles.cardTop}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.itemTitle, { color: theme.text }]}>{d.product}</Text>
                      <Text style={[styles.itemSub, { color: theme.textSecondary }]}>
                        {d.orderNumber} · {d.eta}
                      </Text>
                    </View>
                    <StatusBadge status={d.status} />
                  </View>

                  <View style={styles.metaRow}>
                    <Ionicons name="person-outline" size={14} color={theme.primary} />
                    <Text style={[styles.metaText, { color: theme.text }]}>
                      {d.courierName} ({d.vehicle})
                    </Text>
                  </View>
                  <View style={styles.metaRow}>
                    <Ionicons name="location-outline" size={14} color={theme.textMuted} />
                    <Text style={[styles.metaText, { color: theme.textSecondary }]} numberOfLines={1}>
                      {d.origin} → {d.destination}
                    </Text>
                  </View>

                  <View style={styles.actionsRow}>
                    {d.courierPhone ? (
                      <Button
                        title="Call Courier"
                        variant="outline"
                        icon="call-outline"
                        onPress={() => dial(d.courierPhone!)}
                        style={{ flex: 1 }}
                      />
                    ) : null}
                    {!delivered ? (
                      <Button
                        title="Live Pickup Map"
                        variant="secondary"
                        icon="navigate-outline"
                        onPress={() => setLiveMapTarget(d)}
                        style={{ flex: 1 }}
                      />
                    ) : null}
                  </View>
                </Card>
              );
            })
          )}
        </View>
      )}

      {tab === 'freight' && (
        <View style={styles.listGap}>
          {freightList.length === 0 ? (
            <EmptyState
              icon="bus-outline"
              title="No inter-city bulk pickups"
              subtitle="Bulk regional orders dispatched to your farm gate will appear here."
            />
          ) : (
            freightList.map((p) => {
              const s = p.shipment;
              const worker = s?.worker;
              const isColdChain = Boolean(worker?.deliveryProfile?.hasRefrigeration);
              return (
                <Card key={p.id} style={styles.itemCard}>
                  <View style={styles.cardTop}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.itemTitle, { color: theme.text }]}>
                        Waybill #{s?.trackingNumber || 'AGRI'} · Stop #{p.pickupSequence}
                      </Text>
                      <Text style={[styles.itemSub, { color: theme.primary }]}>
                        {s?.originCityName || 'Farm Hub'} → {s?.destinationCityName || 'Destination'}
                      </Text>
                    </View>
                    <View
                      style={[
                        styles.confirmPill,
                        {
                          backgroundColor: p.farmerConfirmed ? theme.successBg : theme.warningBg,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.confirmPillText,
                          { color: p.farmerConfirmed ? theme.success : theme.warning },
                        ]}
                      >
                        {p.farmerConfirmed ? 'Handed Over' : 'Awaiting Gate'}
                      </Text>
                    </View>
                  </View>

                  {isColdChain ? (
                    <View style={[styles.coldTag, { backgroundColor: theme.infoBg }]}>
                      <Ionicons name="snow-outline" size={13} color={theme.info} />
                      <Text style={[styles.coldText, { color: theme.info }]}>Cold-Chain Truck</Text>
                    </View>
                  ) : null}

                  <View
                    style={[
                      styles.specBox,
                      { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
                    ]}
                  >
                    <Text style={[styles.specLine, { color: theme.text }]}>
                      Truck: {worker?.deliveryProfile?.vehiclePlate || 'Awaiting Carrier'} (
                      {worker?.deliveryProfile?.vehicleType?.replace(/_/g, ' ') || 'Truck'})
                    </Text>
                    <Text style={[styles.specLine, { color: theme.textSecondary }]}>
                      Carrier: {worker?.fullName || 'Assigned Worker'} ·{' '}
                      {p.collectedQuantityKg ?? 0} kg manifest
                    </Text>
                    <Text style={[styles.specLine, { color: theme.textMuted }]}>
                      Gate: {p.pickupAddress}
                    </Text>
                  </View>

                  <View style={styles.actionsRow}>
                    {worker?.phone ? (
                      <Button
                        title="Call Driver"
                        variant="outline"
                        icon="call-outline"
                        onPress={() => dial(worker.phone!)}
                        style={{ flex: 1 }}
                      />
                    ) : null}
                    {!p.farmerConfirmed && p.orderId ? (
                      <Button
                        title={confirmingOrderId === p.orderId ? 'Confirming…' : 'Confirm Ready'}
                        variant="secondary"
                        loading={confirmingOrderId === p.orderId}
                        onPress={() => void handleConfirmAvailability(p.orderId!)}
                        style={{ flex: 1 }}
                      />
                    ) : null}
                    {!p.farmerConfirmed ? (
                      <Button
                        title="Gate Handover"
                        icon="scale-outline"
                        onPress={() => setHandoverTarget(p)}
                        style={{ flex: 1.2 }}
                      />
                    ) : null}
                  </View>
                </Card>
              );
            })
          )}
        </View>
      )}

      <BottomSheetModal
        visible={Boolean(liveMapTarget)}
        title={`Live Approach · ${liveMapTarget?.orderNumber || ''}`}
        subtitle={`${liveMapTarget?.courierName || 'Courier'} (${liveMapTarget?.vehicle || ''})`}
        onClose={() => setLiveMapTarget(null)}
      >
        {liveMapTarget ? (
          <LiveTrackingMap
            deliveryId={liveMapTarget.id}
            orderId={liveMapTarget.orderId}
            height={280}
          />
        ) : null}
      </BottomSheetModal>

      <GateHandoverModal
        visible={Boolean(handoverTarget)}
        pickup={handoverTarget}
        onClose={() => setHandoverTarget(null)}
        onConfirmed={reload}
      />

      <View style={{ height: 100 }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: Spacing.lg },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: Radius.full,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statsRow: { flexDirection: 'row', gap: Spacing.sm, marginBottom: Spacing.md },
  listGap: { gap: Spacing.md },
  itemCard: { gap: Spacing.xs },
  cardTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: Spacing.sm },
  itemTitle: { fontSize: FontSize.sm, fontWeight: '800' },
  itemSub: { fontSize: FontSize.xs, fontWeight: '600', marginTop: 2 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
  metaText: { flex: 1, fontSize: FontSize.xs },
  actionsRow: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.sm },
  confirmPill: { borderRadius: Radius.full, paddingHorizontal: 10, paddingVertical: 4 },
  confirmPillText: { fontSize: 10, fontWeight: '800' },
  coldTag: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: Radius.full,
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginTop: 4,
  },
  coldText: { fontSize: 10, fontWeight: '800' },
  specBox: { borderWidth: 1, borderRadius: Radius.lg, padding: Spacing.md, gap: 3, marginTop: 4 },
  specLine: { fontSize: FontSize.xs, fontWeight: '600' },
});
