import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Modal, ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useAuth } from '../../../contexts/AuthContext';
import { useToast } from '../../../contexts/ToastContext';
import { buyerApi } from '../../../services/buyerApi';
import { farmerApi } from '../../../services/farmerApi';
import { workerApi } from '../../../services/workerApi';
import { socialApi } from '../../../services/socialApi';
import { logisticsApi, type BuyerShipmentResponse } from '../../../services/logisticsApi';
import { useAsyncResource } from '../../../hooks/useAsyncResource';
import { extractList, formatAddress, getErrorMessage, unwrapResponse } from '../../../utils/format';
import { Button, Card, Divider, ErrorView, Input, LoadingView, ScreenHeader, StatusBadge } from '../../../components/ui';
import { RatingModal, type RatingModalTarget } from '../../../components/RatingModal';
import { ReportModal, type ReportModalTarget } from '../../../components/ReportModal';
import { Colors, FontSize, Radius, Spacing, useThemeColors } from '../../../constants/theme';
import { DeliveryJob, DeliveryTrackingSnapshot, Order } from '../../../types';
import { LiveTrackingMap } from '../../../components/map/LiveTrackingMap';

interface OrderDetailData {
  order: Order | null;
  track: DeliveryTrackingSnapshot | null;
  shipment: BuyerShipmentResponse | null;
}

const CARGO_CONDITIONS = [
  { id: 'SATISFACTORY', label: 'Satisfactory (Undamaged)' },
  { id: 'MINOR_DAMAGE', label: 'Minor Packaging Abrasion' },
  { id: 'DAMAGED', label: 'Damaged Cargo (Auto-Dispute)' },
  { id: 'SPOILED', label: 'Spoiled / Temp Issue (Auto-Dispute)' },
] as const;

const INCIDENT_TYPES = [
  { id: 'DAMAGE', label: 'Cargo Damage' },
  { id: 'DELAY', label: 'Delay' },
  { id: 'TEMPERATURE_EXCURSION', label: 'Cold-Chain Issue' },
  { id: 'SHORTAGE', label: 'Shortage' },
  { id: 'OTHER', label: 'Other' },
] as const;

const STEPS = ['CONFIRMED', 'PREPARING', 'READY_FOR_PICKUP', 'IN_TRANSIT', 'DELIVERED'] as const;
const STEP_LABELS: Record<(typeof STEPS)[number], string> = {
  CONFIRMED: 'Confirmed',
  PREPARING: 'Preparing',
  READY_FOR_PICKUP: 'Ready for Pickup',
  IN_TRANSIT: 'In Transit',
  DELIVERED: 'Delivered',
};

export default function OrderDetailScreen() {
  const { id, tracking } = useLocalSearchParams<{ id: string; tracking?: string }>();
  const router = useRouter();
  const theme = useThemeColors();
  const { showToast } = useToast();
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);

  const [ratingTarget, setRatingTarget] = useState<RatingModalTarget | null>(null);
  const [reportTarget, setReportTarget] = useState<ReportModalTarget | null>(null);
  const [hasRated, setHasRated] = useState(false);

  const [verifyOpen, setVerifyOpen] = useState(false);
  const [verifyOtp, setVerifyOtp] = useState('');
  const [receivedKg, setReceivedKg] = useState('');
  const [cargoCondition, setCargoCondition] = useState('SATISFACTORY');
  const [verifyNotes, setVerifyNotes] = useState('');
  const [photoProofUrl, setPhotoProofUrl] = useState('');
  const [uploadingProof, setUploadingProof] = useState(false);
  const [raiseDispute, setRaiseDispute] = useState(false);

  const [incidentOpen, setIncidentOpen] = useState(false);
  const [incidentType, setIncidentType] = useState('DAMAGE');
  const [incidentDesc, setIncidentDesc] = useState('');

  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');

  const role = user?.role;
  const isBuyer = role === 'BUYER';
  const isFarmer = role === 'FARMER';
  const isWorker = role === 'DELIVERY_WORKER';

  const fetchOrder = useCallback(async (): Promise<OrderDetailData> => {
    let order: Order | null = null;
    if (isBuyer) {
      order = unwrapResponse<Order>(await buyerApi.orderDetails(id));
    } else if (isFarmer) {
      const list = extractList<Order>(await farmerApi.orders(), 'orders', 'items');
      order = list.find((o) => o.id === id) ?? null;
    } else if (isWorker) {
      const list = extractList<DeliveryJob>(await workerApi.deliveries(), 'deliveries', 'jobs');
      const match = list.find((d) => d.id === id || d.orderId === id);
      if (match) {
        order = {
          id: match.orderId || match.id,
          orderNumber: match.orderNumber,
          status: match.status || 'ASSIGNED',
          totalAmount: match.totalAmount,
          deliveryFee: match.deliveryFee,
          buyerName: match.buyerName || match.customerName,
          buyerPhone: match.buyerPhone || match.customerPhone,
          deliveryAddress: match.dropoffAddress || match.deliveryAddress,
          deliveryJobId: match.id,
          items: match.items || match.orderItems,
          createdAt: match.createdAt,
        };
      }
    } else {
      order = unwrapResponse<Order>(await buyerApi.orderDetails(id).catch(() => null));
    }

    let track: DeliveryTrackingSnapshot | null = null;
    let shipment: BuyerShipmentResponse | null = null;
    if (isBuyer) {
      const [trackRes, shipRes] = await Promise.all([
        tracking === '1' ? buyerApi.orderTracking(id).catch(() => null) : Promise.resolve(null),
        logisticsApi.getBuyerShipment(id).catch(() => null),
      ]);
      track = unwrapResponse<DeliveryTrackingSnapshot>(trackRes);
      const rawShip = unwrapResponse<BuyerShipmentResponse>(shipRes);
      if (rawShip && (rawShip.shipmentCreated !== false || rawShip.shipmentOrderId)) {
        shipment = rawShip;
      }
    }
    return { order, track, shipment };
  }, [id, tracking, isBuyer, isFarmer, isWorker]);

  const { data, loading, error, reload } = useAsyncResource(
    fetchOrder,
    'Failed to load order.'
  );
  const order = data?.order ?? null;
  const track = data?.track ?? null;
  const shipment = data?.shipment ?? null;

  // Auto-open rating prompt when a buyer's order is freshly delivered and not yet rated
  useEffect(() => {
    if (!order || !isBuyer || hasRated || ratingTarget) return;
    const isDelivered =
      order.status === 'DELIVERED' || order.status === 'COMPLETED' ||
      order.status === 'PARTIALLY_DELIVERED';
    if (!isDelivered) return;
    void (async () => {
      try {
        const res = await socialApi.getOrderRatingEligibility(order.id);
        const elig = unwrapResponse<{
          farmer?: {
            targetUserId: string;
            name?: string;
            canRate: boolean;
            listingId?: string | null;
            existingRating?: { id: string; rating: number; comment?: string | null } | null;
          } | null;
        }>(res);
        if (elig?.farmer?.canRate && !elig.farmer.existingRating) {
          setRatingTarget({
            orderId: order.id,
            targetUserId: elig.farmer.targetUserId,
            targetRole: 'FARMER',
            targetName: elig.farmer.name || order.farmerName || 'Farmer',
            listingId: elig.farmer.listingId ?? null,
            existingRating: null,
          });
        }
      } catch {
        // non-critical — silently skip
      }
    })();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order?.id, order?.status]);

  if (loading && !data) return <LoadingView label="Loading order…" />;
  if (error || !order) return <ErrorView message={error || 'Order not found.'} onRetry={reload} />;

  const items = order.items || order.orderItems || [];
  const total = order.totalAmount ?? order.totalPrice ?? order.subtotal ?? 0;

  const upperStatus = String(order.status).toUpperCase();
  const CANCELLED = ['CANCELLED', 'REJECTED'].includes(upperStatus);
  const normalizedStatus = ['PENDING', 'PENDING_PAYMENT', 'PENDING_APPROVAL', 'APPROVED'].includes(upperStatus)
    ? 'CONFIRMED'
    : upperStatus;
  const currentIdx = STEPS.indexOf(normalizedStatus as (typeof STEPS)[number]);

  const act = async (fn: () => Promise<unknown>, okMsg: string) => {
    setBusy(true);
    try {
      await fn();
      Alert.alert('Done', okMsg);
      reload();
    } catch (e: unknown) {
      Alert.alert('Error', getErrorMessage(e, 'Action failed.'));
    } finally {
      setBusy(false);
    }
  };

  // Auto-open rating prompt when a buyer's order is freshly delivered and not yet rated
  useEffect(() => {
    if (!order || !isBuyer || hasRated || ratingTarget) return;
    const isDelivered =
      order.status === 'DELIVERED' || order.status === 'COMPLETED' ||
      order.status === 'PARTIALLY_DELIVERED';
    if (!isDelivered) return;
    void (async () => {
      try {
        const res = await socialApi.getOrderRatingEligibility(order.id);
        const elig = unwrapResponse<{
          farmer?: {
            targetUserId: string;
            name?: string;
            canRate: boolean;
            listingId?: string | null;
            existingRating?: { id: string; rating: number; comment?: string | null } | null;
          } | null;
        }>(res);
        if (elig?.farmer?.canRate && !elig.farmer.existingRating) {
          setRatingTarget({
            orderId: order.id,
            targetUserId: elig.farmer.targetUserId,
            targetRole: 'FARMER',
            targetName: elig.farmer.name || order.farmerName || 'Farmer',
            listingId: elig.farmer.listingId ?? null,
            existingRating: null,
          });
        }
      } catch {
        // non-critical — silently skip
      }
    })();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order?.id, order?.status]);

  return (
    <ScrollView style={[styles.screen, { backgroundColor: theme.background }]} contentContainerStyle={styles.content}>
      <ScreenHeader
        title={order.orderNumber || `Order ${String(order.id).slice(0, 8)}`}
        subtitle={order.createdAt ? new Date(order.createdAt).toLocaleString() : undefined}
        right={<StatusBadge status={order.status} />}
      />

      {!CANCELLED && (
        <Card style={styles.timelineCard}>
          <Text style={styles.sectionTitle}>Order Progress</Text>
          <Divider />
          {STEPS.map((s, i) => {
            const done = currentIdx >= i;
            const isCurrent = currentIdx === i;
            return (
              <View key={s} style={styles.stepRow}>
                <View style={styles.stepLeft}>
                  <View style={[styles.stepDot, done && styles.stepDotDone, isCurrent && styles.stepDotCurrent]}>
                    {done ? <Ionicons name="checkmark" size={12} color="#fff" /> : null}
                  </View>
                  {i < STEPS.length - 1 ? <View style={[styles.stepLine, done && styles.stepLineDone]} /> : null}
                </View>
                <Text style={[styles.stepLabel, done && styles.stepLabelDone, isCurrent && styles.stepLabelCurrent]}>
                  {STEP_LABELS[s]}
                </Text>
              </View>
            );
          })}
        </Card>
      )}
      {CANCELLED && (
        <Card style={{ marginBottom: Spacing.md }}>
          <View style={styles.cancelledRow}>
            <Ionicons name="close-circle" size={20} color={Colors.danger} />
            <Text style={styles.cancelledText}>
              This order was {String(order.status).toLowerCase().replace(/_/g, ' ')}.
            </Text>
          </View>
        </Card>
      )}

      {(track || order.deliveryJobId) && !CANCELLED ? (
        <LiveTrackingMap
          deliveryId={order.deliveryJobId ?? track?.deliveryId}
          orderId={order.id}
          initialSnapshot={track}
        />
      ) : null}

      {isBuyer && shipment ? (
        <Card style={{ marginBottom: Spacing.md }}>
          <View style={styles.trackHeader}>
            <Text style={styles.sectionTitle}>Inter-City Freight Waybill</Text>
            <StatusBadge status={shipment.status || order.status} />
          </View>
          <Divider />
          {shipment.originCity || shipment.destinationCity ? (
            <Info label="Corridor" value={`${shipment.originCity || 'Origin'} → ${shipment.destinationCity || 'Destination'}`} />
          ) : null}
          {shipment.trackingNumber ? <Info label="Waybill #" value={shipment.trackingNumber} /> : null}
          {shipment.scheduledPickupDate ? (
            <Info label="Scheduled pickup" value={new Date(shipment.scheduledPickupDate).toLocaleDateString()} />
          ) : null}
          {shipment.estimatedArrivalDate ? (
            <Info label="Estimated arrival" value={new Date(shipment.estimatedArrivalDate).toLocaleDateString()} />
          ) : null}
          {typeof shipment.allocatedTransportCost === 'number' ? (
            <Info label="Allocated freight" value={`ETB ${shipment.allocatedTransportCost.toLocaleString()}`} />
          ) : null}
          {shipment.worker ? (
            <Info
              label="Carrier"
              value={`${shipment.worker.fullName}${shipment.worker.deliveryProfile?.vehiclePlate ? ` · ${shipment.worker.deliveryProfile.vehiclePlate}` : ''}${shipment.worker.deliveryProfile?.hasRefrigeration ? ' (Cold-Chain)' : ''}`}
            />
          ) : null}
          {Array.isArray(shipment.pickups) && shipment.pickups.length > 0 ? (
            <View style={{ marginTop: Spacing.xs }}>
              <Text style={styles.infoLabel}>Pickup Stops ({shipment.pickups.length})</Text>
              {shipment.pickups.map((stop, idx) => (
                <Text key={stop.id || idx} style={{ fontSize: FontSize.xs, color: Colors.textSecondary, marginTop: 2 }}>
                  #{stop.pickupSequence || idx + 1} · {stop.pickupAddress} ({String(stop.status).replace(/_/g, ' ')})
                </Text>
              ))}
            </View>
          ) : null}
          {Array.isArray(shipment.events) && shipment.events.length > 0 ? (
            <View style={{ marginTop: Spacing.sm }}>
              <Text style={styles.infoLabel}>Shipment Events</Text>
              {shipment.events.slice(0, 5).map((ev, eIdx) => (
                <Text key={ev.id || eIdx} style={{ fontSize: FontSize.xs, color: Colors.textSecondary, marginTop: 2 }}>
                  • {ev.status.replace(/_/g, ' ')}
                  {ev.notes ? ` — ${ev.notes}` : ''}
                </Text>
              ))}
            </View>
          ) : null}
          {Array.isArray(shipment.incidents) && shipment.incidents.length > 0 ? (
            <View style={{ marginTop: Spacing.sm, padding: Spacing.sm, borderRadius: Radius.md, backgroundColor: Colors.dangerBg }}>
              <Text style={{ fontSize: FontSize.xs, fontWeight: '800', color: Colors.danger }}>
                Reported Incidents ({shipment.incidents.length})
              </Text>
              {shipment.incidents.map((inc, iIdx) => (
                <Text key={inc.id || iIdx} style={{ fontSize: FontSize.xs, color: Colors.danger, marginTop: 2 }}>
                  • {inc.title || inc.incidentType || 'Incident'}: {inc.description || ''}
                </Text>
              ))}
            </View>
          ) : null}
          {shipment.confirmation ? (
            <View style={{ marginTop: Spacing.sm, padding: Spacing.sm, borderRadius: Radius.md, backgroundColor: Colors.primaryLight }}>
              <Text style={{ fontSize: FontSize.xs, fontWeight: '800', color: Colors.primary }}>
                Verified Scale Net: {shipment.confirmation.receivedQuantityKg ?? 0} kg
                {(shipment.confirmation.shortageQuantityKg ?? 0) > 0
                  ? ` (Shortage: ${shipment.confirmation.shortageQuantityKg} kg)`
                  : ''}
              </Text>
            </View>
          ) : null}
        </Card>
      ) : null}

      {isBuyer && (order.deliveryOtp || shipment?.deliveryOtp) && !CANCELLED && upperStatus !== 'DELIVERED' ? (
        <Card style={{ marginBottom: Spacing.md, borderColor: Colors.primary }}>
          <Text style={styles.sectionTitle}>Delivery Release PIN</Text>
          <Divider />
          <Text style={{ fontSize: 28, fontWeight: '900', letterSpacing: 6, color: Colors.primary, textAlign: 'center', marginVertical: 4 }}>
            {order.deliveryOtp || shipment?.deliveryOtp}
          </Text>
          <Text style={{ fontSize: FontSize.xs, color: Colors.textSecondary, textAlign: 'center' }}>
            Share this PIN with your verified driver only after inspecting your produce at drop-off.
          </Text>
        </Card>
      ) : null}

      {isBuyer &&
      shipment?.shipmentOrderId &&
      !shipment.confirmation &&
      !['CANCELLED', 'DELIVERED', 'PARTIALLY_DELIVERED', 'DISPUTED', 'PENDING_APPROVAL', 'PENDING_PAYMENT', 'REFUNDED'].includes(upperStatus) ? (
        <View style={{ gap: Spacing.sm, marginBottom: Spacing.md }}>
          <Button
            title="Verify Scale Weight & Confirm OTP"
            icon="scale-outline"
            onPress={() => {
              const expectedKg =
                shipment.cargoWeightKg ??
                (items.reduce((s, it) => s + Number(it.quantity ?? 0), 0) || 100);
              setReceivedKg(String(expectedKg));
              setVerifyOtp(order.deliveryOtp || shipment.deliveryOtp || '');
              setCargoCondition('SATISFACTORY');
              setVerifyNotes('');
              setPhotoProofUrl('');
              setRaiseDispute(false);
              setVerifyOpen(true);
            }}
          />
          <Button
            title="Report Transit Incident"
            variant="outline"
            icon="warning-outline"
            onPress={() => {
              setIncidentType('DAMAGE');
              setIncidentDesc('');
              setIncidentOpen(true);
            }}
          />
        </View>
      ) : null}

      <Card style={{ marginBottom: Spacing.md }}>
        <Text style={styles.sectionTitle}>Items</Text>
        <Divider />
        {items.length > 0 ? (
          items.map((it, i) => (
            <View key={it.id || `item-${i}`} style={styles.itemRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.itemName}>{it.productName || it.name || 'Item'}</Text>
                <Text style={styles.itemMeta}>×{it.quantity ?? 1}{it.unit ? ` ${it.unit}` : ''}</Text>
              </View>
              <Text style={styles.itemPrice}>
                ETB {Number(it.totalPrice ?? it.subtotal ?? (it.unitPrice ?? it.agreedUnitPrice ?? it.pricePerUnit ?? 0) * (it.quantity ?? 1)).toLocaleString()}
              </Text>
            </View>
          ))
        ) : order.productName ? (
          <View style={styles.itemRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.itemName}>{order.productName}</Text>
              <Text style={styles.itemMeta}>×{order.quantity ?? 1}{order.unit ? ` ${order.unit}` : ''}</Text>
            </View>
            <Text style={styles.itemPrice}>ETB {Number(total).toLocaleString()}</Text>
          </View>
        ) : (
          <Text style={styles.muted}>{order.itemsCount ?? 0} item(s)</Text>
        )}
        <Divider />
        <View style={styles.totalRow}>
          <Text style={styles.totalLabel}>Total</Text>
          <Text style={styles.totalValue}>ETB {Number(total).toLocaleString()}</Text>
        </View>
        {order.deliveryFee != null ? (
          <Text style={styles.itemMeta}>Delivery fee: ETB {Number(order.deliveryFee).toLocaleString()}</Text>
        ) : null}
      </Card>

      <Card style={{ marginBottom: Spacing.md }}>
        <Text style={styles.sectionTitle}>Details</Text>
        <Divider />
        {order.buyerName ? <Info label="Buyer" value={order.buyerName} /> : null}
        {order.buyerPhone ? <Info label="Buyer phone" value={order.buyerPhone} /> : null}
        {order.farmerName ? <Info label="Farmer" value={order.farmerName} /> : null}
        {(() => {
          const workerId = order.deliveryJob?.workerId ?? shipment?.worker?.id ?? null;
          const workerLabel =
            order.deliveryJob?.assignedWorkerName || shipment?.worker?.fullName || order.driverName;
          if (!workerLabel) return null;
          if (workerId) {
            return (
              <TouchableOpacity
                style={styles.infoRow}
                onPress={() =>
                  router.push({ pathname: '/shared/worker/[id]', params: { id: workerId } })
                }
                accessibilityRole="button"
                accessibilityLabel={`View courier profile for ${workerLabel}`}
              >
                <Text style={[styles.infoLabel, { color: theme.textMuted }]}>Courier</Text>
                <View style={{ flex: 1, flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 4 }}>
                  <Text style={[styles.infoValue, { flex: 0, color: theme.primary }]}>{workerLabel}</Text>
                  <Ionicons name="chevron-forward" size={14} color={theme.primary} />
                </View>
              </TouchableOpacity>
            );
          }
          return <Info label="Driver" value={workerLabel} />;
        })()}
        {order.paymentMethod ? <Info label="Payment" value={order.paymentMethod.replace(/_/g, ' ')} /> : null}
        {order.paymentStatus ? (
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Payment status</Text>
            <StatusBadge status={order.paymentStatus} />
          </View>
        ) : null}
        <Info label="Delivery address" value={formatAddress(order.deliveryAddress)} />
      </Card>

      {isBuyer && ['PENDING', 'PENDING_PAYMENT', 'PENDING_APPROVAL', 'APPROVED', 'CONFIRMED', 'PREPARING', 'READY_FOR_PICKUP'].includes(upperStatus) && (
        <Button
          title="Cancel Order"
          variant="danger"
          loading={busy}
          onPress={() => {
            setCancelReason('');
            setCancelOpen(true);
          }}
        />
      )}
      {isBuyer && (upperStatus === 'DELIVERED' || upperStatus === 'PARTIALLY_DELIVERED') && (
        <View style={{ gap: Spacing.sm, marginTop: Spacing.sm }}>
          <Button
            title="Rate or Update Review"
            variant="outline"
            icon="star-outline"
            loading={busy}
            onPress={() => {
              void (async () => {
                setBusy(true);
                try {
                  const res = await socialApi.getOrderRatingEligibility(order.id);
                  const elig = unwrapResponse<{
                    eligible?: boolean;
                    farmer?: {
                      targetUserId: string;
                      name?: string;
                      canRate: boolean;
                      listingId?: string | null;
                      existingRating?: { id: string; rating: number; comment?: string | null } | null;
                    } | null;
                    deliveryWorker?: {
                      targetUserId: string;
                      name?: string;
                      canRate: boolean;
                      existingRating?: { id: string; rating: number; comment?: string | null } | null;
                    } | null;
                  }>(res);

                  const candidates: RatingModalTarget[] = [];
                  if (elig?.farmer?.targetUserId && (elig.farmer.canRate || elig.farmer.existingRating)) {
                    candidates.push({
                      orderId: order.id,
                      targetUserId: elig.farmer.targetUserId,
                      targetRole: 'FARMER',
                      targetName: elig.farmer.name || order.farmerName || 'Farmer',
                      listingId: elig.farmer.listingId ?? null,
                      existingRating: elig.farmer.existingRating ?? null,
                    });
                  }
                  if (
                    elig?.deliveryWorker?.targetUserId &&
                    (elig.deliveryWorker.canRate || elig.deliveryWorker.existingRating)
                  ) {
                    candidates.push({
                      orderId: order.id,
                      targetUserId: elig.deliveryWorker.targetUserId,
                      targetRole: 'DELIVERY_WORKER',
                      targetName:
                        elig.deliveryWorker.name ||
                        order.deliveryJob?.assignedWorkerName ||
                        order.driverName ||
                        'Courier',
                      existingRating: elig.deliveryWorker.existingRating ?? null,
                    });
                  }

                  if (candidates.length === 0) {
                    showToast('Ratings are not available for this order yet.', 'info');
                    return;
                  }
                  if (candidates.length === 1) {
                    setRatingTarget(candidates[0]);
                    return;
                  }
                  Alert.alert('Select Participant to Rate', 'Choose whose rating to submit or edit:', [
                    { text: 'Cancel', style: 'cancel' },
                    ...candidates.map((cand) => ({
                      text: `${cand.targetRole === 'DELIVERY_WORKER' ? 'Courier' : 'Farmer'}: ${cand.targetName}${cand.existingRating ? ' (Edit)' : ''}`,
                      onPress: () => setRatingTarget(cand),
                    })),
                  ]);
                } catch (e: unknown) {
                  showToast(getErrorMessage(e, 'Could not load rating options.'), 'error');
                } finally {
                  setBusy(false);
                }
              })();
            }}
          />
          <Button
            title="Report Participant Issue"
            variant="outline"
            icon="flag-outline"
            onPress={() => {
              void (async () => {
                const reportChoices: ReportModalTarget[] = [];
                const workerId = order.deliveryJob?.workerId ?? shipment?.worker?.id ?? null;
                let farmerTargetId: string | null = null;
                try {
                  const res = await socialApi.getOrderRatingEligibility(order.id);
                  const elig = unwrapResponse<{
                    farmer?: { targetUserId?: string; name?: string } | null;
                  }>(res);
                  farmerTargetId = elig?.farmer?.targetUserId ?? null;
                } catch {
                  farmerTargetId = null;
                }
                if (farmerTargetId) {
                  reportChoices.push({
                    targetType: 'FARMER',
                    targetId: farmerTargetId,
                    targetLabel: order.farmerName || 'Farmer',
                    relatedOrderId: order.id,
                  });
                }
                if (workerId) {
                  reportChoices.push({
                    targetType: 'DELIVERY_WORKER',
                    targetId: workerId,
                    targetLabel:
                      order.deliveryJob?.assignedWorkerName ||
                      shipment?.worker?.fullName ||
                      order.driverName ||
                      'Delivery Courier',
                    relatedOrderId: order.id,
                  });
                }
                if (reportChoices.length === 0) {
                  router.push({ pathname: '/shared/support', params: { orderId: order.id } });
                  return;
                }
                if (reportChoices.length === 1) {
                  setReportTarget(reportChoices[0]);
                  return;
                }
                Alert.alert('Report Concern', 'Select who this moderation report relates to:', [
                  { text: 'Cancel', style: 'cancel' },
                  ...reportChoices.map((choice) => ({
                    text: `${choice.targetType === 'DELIVERY_WORKER' ? 'Courier' : 'Farmer'}: ${choice.targetLabel}`,
                    onPress: () => setReportTarget(choice),
                  })),
                  {
                    text: 'Open Order Support Ticket',
                    onPress: () => router.push({ pathname: '/shared/support', params: { orderId: order.id } }),
                  },
                ]);
              })();
            }}
          />
          <Button
            title="Open Support Ticket"
            variant="ghost"
            icon="help-buoy-outline"
            onPress={() => router.push({ pathname: '/shared/support', params: { orderId: order.id } })}
          />
        </View>
      )}
      {isFarmer && ['APPROVED', 'CONFIRMED', 'PREPARING'].includes(order.status) && (
        <View style={{ gap: Spacing.sm }}>
          {['APPROVED', 'CONFIRMED'].includes(order.status) && (
            <Button title="Mark Preparing" loading={busy} onPress={() => act(() => farmerApi.updateOrderStatus(order.id, 'PREPARING'), 'Marked preparing.')} />
          )}
          <Button title="Mark Ready for Pickup" variant="secondary" loading={busy} onPress={() => act(() => farmerApi.updateOrderStatus(order.id, 'READY_FOR_PICKUP'), 'Marked ready.')} />
        </View>
      )}
      {isWorker && !['DELIVERED', 'CANCELLED'].includes(order.status) && order.deliveryJobId && (
        <Button
          title="Open Delivery"
          onPress={() => router.push({ pathname: '/shared/delivery/[id]', params: { id: order.deliveryJobId! } })}
        />
      )}
      <View style={{ height: 40 }} />

      <Modal visible={verifyOpen} animationType="slide" onRequestClose={() => setVerifyOpen(false)}>
        <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.trackHeader}>
            <Text style={styles.sectionTitle}>Verify Cargo &amp; Scale Weight</Text>
            <TouchableOpacity onPress={() => setVerifyOpen(false)}>
              <Ionicons name="close" size={22} color={Colors.text} />
            </TouchableOpacity>
          </View>
          <Divider />
          <Input
            label="Measured Net Weight Received (kg) *"
            value={receivedKg}
            onChangeText={setReceivedKg}
            keyboardType="decimal-pad"
            placeholder="0"
          />
          <Text style={[styles.infoLabel, { marginBottom: Spacing.xs }]}>Cargo Condition</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs, marginBottom: Spacing.md }}>
            {CARGO_CONDITIONS.map((cond) => {
              const active = cargoCondition === cond.id;
              return (
                <TouchableOpacity
                  key={cond.id}
                  onPress={() => setCargoCondition(cond.id)}
                  style={{
                    paddingHorizontal: Spacing.md,
                    paddingVertical: 7,
                    borderRadius: Radius.full,
                    borderWidth: 1,
                    borderColor: active ? Colors.primary : Colors.border,
                    backgroundColor: active ? Colors.primaryLight : Colors.surface,
                  }}
                >
                  <Text style={{ fontSize: FontSize.xs, fontWeight: '700', color: active ? Colors.primary : Colors.textSecondary }}>
                    {cond.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
            <Text style={styles.infoLabel}>6-Digit Release OTP *</Text>
            <TouchableOpacity
              onPress={() => {
                void (async () => {
                  try {
                    const res = await logisticsApi.regenerateOtp(order.id);
                    const fresh = unwrapResponse<{ deliveryOtp?: string }>(res)?.deliveryOtp;
                    if (fresh) {
                      setVerifyOtp(fresh);
                      Alert.alert('OTP Refreshed', `Fresh delivery PIN: ${fresh}`);
                      reload();
                    }
                  } catch (e: unknown) {
                    Alert.alert('Refresh failed', getErrorMessage(e, 'Could not refresh OTP.'));
                  }
                })();
              }}
            >
              <Text style={{ fontSize: FontSize.xs, fontWeight: '700', color: Colors.primary }}>
                Refresh Expired/Locked OTP
              </Text>
            </TouchableOpacity>
          </View>
          <Input
            value={verifyOtp}
            onChangeText={setVerifyOtp}
            keyboardType="number-pad"
            maxLength={6}
            placeholder="6-digit OTP"
          />
          <Button
            title={uploadingProof ? 'Uploading Photo…' : photoProofUrl ? 'Scale Photo Attached ✓' : 'Upload Scale Photo (Optional)'}
            variant="outline"
            loading={uploadingProof}
            style={{ marginBottom: Spacing.md }}
            onPress={() => {
              void (async () => {
                const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
                if (!perm.granted) return;
                const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
                if (picked.canceled || !picked.assets[0]) return;
                setUploadingProof(true);
                try {
                  const asset = picked.assets[0];
                  const upRes = await logisticsApi.uploadMedia({
                    uri: asset.uri,
                    name: asset.fileName || `scale-${Date.now()}.jpg`,
                    type: asset.mimeType || 'image/jpeg',
                  });
                  const uploaded = unwrapResponse<{ secureUrl?: string }>(upRes);
                  if (uploaded?.secureUrl) setPhotoProofUrl(uploaded.secureUrl);
                } catch (e: unknown) {
                  Alert.alert('Upload failed', getErrorMessage(e, 'Could not upload evidence photo.'));
                } finally {
                  setUploadingProof(false);
                }
              })();
            }}
          />
          <Input
            label="Inspector Notes (Optional)"
            value={verifyNotes}
            onChangeText={setVerifyNotes}
            multiline
            placeholder="Scale reading or condition notes…"
          />
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: Spacing.lg }}>
            <Text style={{ flex: 1, fontSize: FontSize.xs, color: Colors.danger, fontWeight: '700', paddingRight: Spacing.sm }}>
              Flag Cargo Dispute (hold payout for admin review)
            </Text>
            <Switch value={raiseDispute} onValueChange={setRaiseDispute} />
          </View>
          <Button
            title="Submit Delivery Verification"
            loading={busy}
            onPress={() => {
              const kg = Number(receivedKg);
              if (!Number.isFinite(kg) || kg < 0) {
                Alert.alert('Invalid weight', 'Enter a non-negative scale weight.');
                return;
              }
              if (!verifyOtp.trim() || !shipment?.shipmentOrderId) {
                Alert.alert('Missing OTP', 'Enter your 6-digit release PIN.');
                return;
              }
              void act(async () => {
                await logisticsApi.verifyDelivery({
                  shipmentOrderId: shipment.shipmentOrderId!,
                  otpCode: verifyOtp.trim(),
                  receivedQuantityKg: kg,
                  cargoCondition,
                  buyerNotes: verifyNotes.trim() || undefined,
                  photoEvidenceUrl: photoProofUrl || undefined,
                  raiseDispute: raiseDispute || undefined,
                });
                setVerifyOpen(false);
              }, 'Delivery verification submitted.');
            }}
          />
        </ScrollView>
      </Modal>

      <Modal visible={incidentOpen} transparent animationType="fade" onRequestClose={() => setIncidentOpen(false)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: Spacing.lg }}>
          <Card style={{ gap: Spacing.sm }}>
            <Text style={styles.sectionTitle}>Report Transit Incident</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs }}>
              {INCIDENT_TYPES.map((t) => {
                const active = incidentType === t.id;
                return (
                  <TouchableOpacity
                    key={t.id}
                    onPress={() => setIncidentType(t.id)}
                    style={{
                      paddingHorizontal: Spacing.md,
                      paddingVertical: 6,
                      borderRadius: Radius.full,
                      borderWidth: 1,
                      borderColor: active ? Colors.primary : Colors.border,
                      backgroundColor: active ? Colors.primaryLight : Colors.surfaceAlt,
                    }}
                  >
                    <Text style={{ fontSize: FontSize.xs, fontWeight: '700', color: active ? Colors.primary : Colors.textSecondary }}>
                      {t.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <Input
              label="Description *"
              value={incidentDesc}
              onChangeText={setIncidentDesc}
              multiline
              placeholder="Describe cargo damage, delay, or issue…"
            />
            <View style={{ flexDirection: 'row', gap: Spacing.sm }}>
              <Button title="Cancel" variant="outline" onPress={() => setIncidentOpen(false)} style={{ flex: 1 }} />
              <Button
                title="Submit"
                loading={busy}
                style={{ flex: 1 }}
                onPress={() => {
                  if (!incidentDesc.trim() || !shipment?.shipmentId) return;
                  void act(async () => {
                    await logisticsApi.reportIncident(shipment.shipmentId!, {
                      type: incidentType,
                      title: `Buyer Report: ${incidentType.replace(/_/g, ' ')}`,
                      description: incidentDesc.trim(),
                    });
                    setIncidentOpen(false);
                  }, 'Incident reported to logistics team.');
                }}
              />
            </View>
          </Card>
        </View>
      </Modal>

      <Modal visible={cancelOpen} transparent animationType="fade" onRequestClose={() => setCancelOpen(false)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: Spacing.lg }}>
          <Card style={{ gap: Spacing.sm }}>
            <Text style={styles.sectionTitle}>Cancel Order</Text>
            <Text style={{ fontSize: FontSize.xs, color: Colors.textSecondary }}>
              Reserved stock will be released immediately back to the farmer.
            </Text>
            <Input
              label="Reason (optional)"
              value={cancelReason}
              onChangeText={setCancelReason}
              placeholder="e.g. Changed delivery date"
            />
            <View style={{ flexDirection: 'row', gap: Spacing.sm }}>
              <Button title="Keep Order" variant="outline" onPress={() => setCancelOpen(false)} style={{ flex: 1 }} />
              <Button
                title="Confirm Cancel"
                variant="danger"
                loading={busy}
                style={{ flex: 1 }}
                onPress={() => {
                  void act(async () => {
                    await buyerApi.cancelOrder(order.id, cancelReason.trim() || undefined);
                    setCancelOpen(false);
                  }, 'Order cancelled.');
                }}
              />
            </View>
          </Card>
        </View>
      </Modal>

      <RatingModal
        visible={Boolean(ratingTarget)}
        target={ratingTarget}
        onClose={() => setRatingTarget(null)}
        onSubmitted={() => {
          setHasRated(true);
          showToast('Thank you! Your rating has been saved.', 'success');
          void reload();
        }}
      />

      <ReportModal
        visible={Boolean(reportTarget)}
        target={reportTarget}
        onClose={() => setReportTarget(null)}
        onSubmitted={() => {
          showToast('Report submitted for moderation review.', 'success');
        }}
      />
    </ScrollView>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.lg },
  trackCard: { borderColor: Colors.info, marginBottom: Spacing.md },
  trackHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sectionTitle: { fontSize: FontSize.md, fontWeight: '800', color: Colors.text },
  itemRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: Spacing.sm },
  itemName: { fontSize: FontSize.sm, fontWeight: '700', color: Colors.text },
  itemMeta: { fontSize: FontSize.xs, color: Colors.textMuted, marginTop: 2 },
  itemPrice: { fontSize: FontSize.sm, fontWeight: '700', color: Colors.primary },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: Spacing.sm },
  totalLabel: { fontSize: FontSize.md, fontWeight: '800', color: Colors.text },
  totalValue: { fontSize: FontSize.lg, fontWeight: '800', color: Colors.primary },
  infoRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 6, gap: Spacing.md },
  infoLabel: { fontSize: FontSize.xs, color: Colors.textMuted },
  infoValue: { fontSize: FontSize.sm, fontWeight: '600', color: Colors.text, flex: 1, textAlign: 'right' },
  muted: { fontSize: FontSize.sm, color: Colors.textMuted },
  timelineCard: { marginBottom: Spacing.md },
  stepRow: { flexDirection: 'row', alignItems: 'flex-start', minHeight: 30 },
  stepLeft: { width: 22, alignItems: 'center' },
  stepDot: {
    width: 20, height: 20, borderRadius: 10, backgroundColor: Colors.border,
    alignItems: 'center', justifyContent: 'center',
  },
  stepDotDone: { backgroundColor: Colors.success },
  stepDotCurrent: { backgroundColor: Colors.primary, borderWidth: 3, borderColor: Colors.primaryLight },
  stepLine: { width: 2, flex: 1, backgroundColor: Colors.border, minHeight: 12 },
  stepLineDone: { backgroundColor: Colors.success },
  stepLabel: { fontSize: FontSize.sm, color: Colors.textMuted, marginLeft: Spacing.sm, paddingTop: 1 },
  stepLabelDone: { color: Colors.textSecondary, fontWeight: '600' },
  stepLabelCurrent: { color: Colors.primary, fontWeight: '800' },
  cancelledRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  cancelledText: { fontSize: FontSize.sm, fontWeight: '700', color: Colors.danger },
});
