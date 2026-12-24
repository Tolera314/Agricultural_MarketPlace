'use client';

import React from 'react';
import Link from 'next/link';
import {
  Truck,
  X,
  Phone,
  ExternalLink,
  Flag,
  KeyRound,
  Check,
  Copy,
  CheckCircle2,
  AlertTriangle,
  Scale,
} from 'lucide-react';
import { LiveTrackingMap } from '@/components/map/LiveTrackingMap';
import type { ReportTargetPayload } from '@/components/moderation/ReportDialog';

export interface BuyerDeliveryTrackingModalProps {
  trackingOrder: any;
  orders: any[];
  copiedOtp: boolean;
  setCopiedOtp: (copied: boolean) => void;
  isIncidentOpen: boolean;
  setIsIncidentOpen: (open: boolean) => void;
  incidentForm: { incidentType: string; description: string };
  setIncidentForm: React.Dispatch<React.SetStateAction<{ incidentType: string; description: string }>>;
  isSubmittingIncident: boolean;
  onSubmitIncident: (e: React.FormEvent) => void;
  onClose: () => void;
  onOpenVerifyDeliveryModal: (order: any) => void;
  onReportTarget: (target: ReportTargetPayload) => void;
}

export default function BuyerDeliveryTrackingModal({
  trackingOrder,
  orders,
  copiedOtp,
  setCopiedOtp,
  isIncidentOpen,
  setIsIncidentOpen,
  incidentForm,
  setIncidentForm,
  isSubmittingIncident,
  onSubmitIncident,
  onClose,
  onOpenVerifyDeliveryModal,
  onReportTarget,
}: BuyerDeliveryTrackingModalProps) {
  if (!trackingOrder) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
      <div className="bg-white dark:bg-[#0D221A] rounded-2xl border border-[#E5EDE7] dark:border-[#132A20] max-w-2xl w-full p-5 sm:p-6 space-y-5 shadow-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between pb-3 border-b border-[#E5EDE7] dark:border-[#132A20]">
          <div className="flex items-center gap-2">
            <Truck className="w-5 h-5 text-[#075C3B] dark:text-[#34D399]" />
            <div>
              <h3 className="font-bold text-sm text-[#1E2923] dark:text-white">
                {trackingOrder.isIntercity ? 'Inter-City Freight Tracking' : 'Delivery Tracking'}
              </h3>
              <div className="text-[10px] text-gray-500 font-mono">
                Order #{trackingOrder.orderNumber} {trackingOrder.trackingNumber ? `• Waybill: ${trackingOrder.trackingNumber}` : ''}
              </div>
            </div>
          </div>
          <button onClick={onClose} className="p-1 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        {(trackingOrder.deliveryId || trackingOrder.orderId || trackingOrder.shipmentOrderId) && (
          <LiveTrackingMap
            targetId={String(
              trackingOrder.deliveryId || trackingOrder.orderId || trackingOrder.shipmentOrderId
            )}
            heightClassName="h-64"
            title="Real-Time Delivery Map & ETA"
          />
        )}

        <div className="bg-[#F4F7F5] dark:bg-[#11241B] p-3.5 rounded-xl space-y-2 text-xs">
          {trackingOrder.isIntercity && (trackingOrder.originCity || trackingOrder.destinationCity) && (
            <div className="space-y-1 pb-2 border-b border-[#E5EDE7] dark:border-[#1A3528]">
              <div className="flex items-center justify-between text-[11px] font-semibold text-[#517663] dark:text-[#88B8A0]">
                <span>{trackingOrder.originCity || 'Origin'} → {trackingOrder.destinationCity || 'Destination'}</span>
                {trackingOrder.trackingNumber && <span className="font-mono">{trackingOrder.trackingNumber}</span>}
              </div>
              <div className="flex flex-wrap gap-3 text-[10px] text-[#68766C] dark:text-[#88A89A]">
                {trackingOrder.scheduledPickupDate && (
                  <span>Pickup: {new Date(trackingOrder.scheduledPickupDate).toLocaleDateString()}</span>
                )}
                {trackingOrder.estimatedArrivalDate && (
                  <span>ETA: {new Date(trackingOrder.estimatedArrivalDate).toLocaleDateString()}</span>
                )}
                {typeof trackingOrder.allocatedTransportCost === 'number' && (
                  <span className="font-semibold text-[#075C3B] dark:text-[#34D399]">
                    Allocated Freight: ETB {trackingOrder.allocatedTransportCost.toLocaleString()}
                  </span>
                )}
              </div>
            </div>
          )}
          {trackingOrder.isIntercity && Array.isArray(trackingOrder.pickups) && trackingOrder.pickups.length > 0 && (
            <div className="space-y-1 pb-2 border-b border-[#E5EDE7] dark:border-[#1A3528]">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#517663] dark:text-[#88B8A0]">
                Farm-Gate Pickup Stops ({trackingOrder.pickups.length})
              </div>
              {trackingOrder.pickups.map((stop: any, sIdx: number) => (
                <div key={stop.id || sIdx} className="flex items-center justify-between text-[11px]">
                  <span className="truncate pr-2">
                    #{stop.pickupSequence || sIdx + 1} · {stop.pickupAddress || 'Producer Gate'}
                  </span>
                  <span className="text-[10px] font-bold text-[#075C3B] dark:text-[#34D399] shrink-0">
                    {String(stop.status || 'PENDING').replace(/_/g, ' ')}
                  </span>
                </div>
              ))}
            </div>
          )}
          <div className="flex items-center justify-between">
            <span className="font-bold text-[#075C3B] dark:text-[#34D399]">
              {trackingOrder.isIntercity ? 'Assigned Inter-City Truck Worker' : 'Assigned Courier'}
            </span>
            {trackingOrder.worker?.deliveryProfile?.hasRefrigeration && (
              <span className="px-2 py-0.5 rounded-full text-[9px] font-extrabold bg-cyan-100 text-cyan-800 dark:bg-cyan-950 dark:text-cyan-300">
                ❄️ Cold-Chain Active
              </span>
            )}
          </div>
          <div className="text-[#1E2923] dark:text-white font-semibold">
            {trackingOrder.isIntercity
              ? `${trackingOrder.worker?.fullName || 'Awaiting Assigned Truck Worker'} (${trackingOrder.worker?.deliveryProfile?.vehiclePlate || trackingOrder.worker?.deliveryProfile?.vehicleType?.replace(/_/g, ' ') || 'Commercial Truck'})`
              : `${trackingOrder.courier?.name} (${trackingOrder.courier?.vehicleType})`}
          </div>
          <div className="text-[#517663] dark:text-[#88B8A0] flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1.5">
              <Phone className="w-3.5 h-3.5" />
              <a
                href={`tel:${trackingOrder.isIntercity ? trackingOrder.worker?.phone : trackingOrder.courier?.phone}`}
                className="hover:underline font-bold text-emerald-600"
              >
                {trackingOrder.isIntercity ? trackingOrder.worker?.phone || '+251 91 100 0000' : trackingOrder.courier?.phone}
              </a>
            </div>
            {(trackingOrder.courier?.id || trackingOrder.worker?.id) && (
              <div className="flex items-center gap-2">
                <Link
                  href={`/workers/${encodeURIComponent(trackingOrder.courier?.id || trackingOrder.worker?.id)}`}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-[#075C3B] dark:text-[#34D399] hover:underline"
                >
                  <span>Driver Profile</span>
                  <ExternalLink className="w-3 h-3" />
                </Link>
                <button
                  type="button"
                  onClick={() =>
                    onReportTarget({
                      targetType: 'DELIVERY_WORKER',
                      targetId: trackingOrder.courier?.id || trackingOrder.worker?.id,
                      targetLabel: trackingOrder.courier?.name || trackingOrder.worker?.fullName || 'Assigned Driver',
                      relatedOrderId: trackingOrder.orderId,
                    })
                  }
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 dark:text-amber-400 hover:underline cursor-pointer"
                >
                  <Flag className="w-3 h-3" />
                  <span>Report</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {trackingOrder.isIntercity && trackingOrder.deliveryOtp && (
          <div className="bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 p-3.5 rounded-xl space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-emerald-600" />
                Delivery Release PIN
              </span>
              <button
                type="button"
                onClick={() => {
                  if (trackingOrder.deliveryOtp) {
                    navigator.clipboard.writeText(trackingOrder.deliveryOtp);
                    setCopiedOtp(true);
                    setTimeout(() => setCopiedOtp(false), 2000);
                  }
                }}
                className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400 hover:underline flex items-center gap-1 cursor-pointer"
              >
                {copiedOtp ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                {copiedOtp ? 'Copied' : 'Copy PIN'}
              </button>
            </div>
            <div className="text-2xl font-mono font-black tracking-widest text-[#075C3B] dark:text-[#34D399]">
              {trackingOrder.deliveryOtp}
            </div>
            <p className="text-[10px] text-[#517663] dark:text-[#88B8A0]">
              Provide this code to the driver upon gate unloading to confirm scale weight receipt.
            </p>
          </div>
        )}

        {trackingOrder.confirmation && (
          <div className="p-3 bg-emerald-100/60 dark:bg-emerald-950/80 rounded-xl border border-emerald-300 text-xs space-y-1">
            <div className="font-bold text-emerald-900 dark:text-emerald-200 flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              <span>Cargo Received & Verified</span>
            </div>
            <div className="text-[11px] text-emerald-800 dark:text-emerald-300">
              Scale Net: {trackingOrder.confirmation.receivedQuantityKg} kg{' '}
              {trackingOrder.confirmation.shortageQuantityKg > 0 && (
                <span className="text-amber-700 font-bold">
                  (Shortage: {trackingOrder.confirmation.shortageQuantityKg} kg)
                </span>
              )}
            </div>
          </div>
        )}

        <div className="space-y-3">
          {trackingOrder.isIntercity ? (
            trackingOrder.events?.length > 0 ? (
              trackingOrder.events.map((ev: any, idx: number) => (
                <div key={idx} className="flex items-start gap-3 text-xs">
                  <div className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] shrink-0 mt-0.5 bg-emerald-600 text-white">
                    ✓
                  </div>
                  <div>
                    <div className="font-bold text-[#1E2923] dark:text-white">{ev.status?.replace(/_/g, ' ')}</div>
                    {ev.notes && <div className="text-[11px] text-gray-500">{ev.notes}</div>}
                    <div className="text-[10px] text-[#7A9988]">
                      {new Date(ev.occurredAt).toLocaleTimeString()}
                    </div>
                  </div>
                </div>
              ))
            ) : (
              <div className="text-xs text-gray-500 italic">No milestone events logged yet.</div>
            )
          ) : (
            trackingOrder.timeline?.map((step: any, idx: number) => (
              <div key={idx} className="flex items-start gap-3 text-xs">
                <div
                  className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] shrink-0 mt-0.5 ${
                    step.done
                      ? 'bg-emerald-600 text-white'
                      : 'bg-gray-200 text-gray-500 dark:bg-gray-800'
                  }`}
                >
                  ✓
                </div>
                <div>
                  <div className="font-bold text-[#1E2923] dark:text-white">{step.title}</div>
                  {step.time && (
                    <div className="text-[10px] text-[#7A9988]">
                      {new Date(step.time).toLocaleTimeString()}
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
        </div>

        {trackingOrder.isIntercity && trackingOrder.incidents?.length > 0 && (
          <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-xl text-xs space-y-1.5">
            <div className="font-bold text-rose-800 dark:text-rose-300 flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>Reported Transit Incidents ({trackingOrder.incidents.length})</span>
            </div>
            {trackingOrder.incidents.map((inc: any, idx: number) => (
              <div key={inc.id || idx} className="text-[11px] text-rose-700 dark:text-rose-300">
                <strong>{inc.incidentType?.replace(/_/g, ' ') || 'Incident'}:</strong> {inc.description}
              </div>
            ))}
          </div>
        )}

        {trackingOrder.isIntercity && !trackingOrder.confirmation && trackingOrder.orderStatus !== 'CANCELLED' && (
          <div className="space-y-2">
            <button
              onClick={() => {
                const orderMatch = orders.find((o) => o.id === trackingOrder.orderId);
                onClose();
                onOpenVerifyDeliveryModal(
                  orderMatch || {
                    id: trackingOrder.orderId,
                    orderNumber: trackingOrder.orderNumber,
                    deliveryOtp: trackingOrder.deliveryOtp,
                  }
                );
              }}
              className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer flex items-center justify-center gap-2"
            >
              <Scale className="w-4 h-4" />
              <span>Confirm Offloading & Scale Weight</span>
            </button>
            {trackingOrder.shipmentOrderId && (
              !isIncidentOpen ? (
                <button
                  type="button"
                  onClick={() => setIsIncidentOpen(true)}
                  className="w-full py-2 border border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300 rounded-xl text-xs font-semibold hover:bg-amber-50 dark:hover:bg-amber-950/30 cursor-pointer"
                >
                  Report Transit / Cargo Incident
                </button>
              ) : (
                <form
                  onSubmit={onSubmitIncident}
                  className="p-3 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50/50 dark:bg-amber-950/30 space-y-2 text-xs"
                >
                  <select
                    value={incidentForm.incidentType}
                    onChange={(e) => setIncidentForm((f) => ({ ...f, incidentType: e.target.value }))}
                    className="w-full p-2 rounded-lg border border-amber-200 dark:border-amber-800 bg-white dark:bg-[#07130D]"
                  >
                    <option value="DAMAGE">Cargo Damage</option>
                    <option value="DELAY">Delay</option>
                    <option value="TEMPERATURE_EXCURSION">Cold-Chain / Temperature Issue</option>
                    <option value="SHORTAGE">Missing / Short Quantity</option>
                    <option value="OTHER">Other Transit Issue</option>
                  </select>
                  <textarea
                    rows={2}
                    required
                    value={incidentForm.description}
                    onChange={(e) => setIncidentForm((f) => ({ ...f, description: e.target.value }))}
                    placeholder="Describe what happened with this shipment..."
                    className="w-full p-2 rounded-lg border border-amber-200 dark:border-amber-800 bg-white dark:bg-[#07130D]"
                  />
                  <div className="flex justify-end gap-2">
                    <button type="button" onClick={() => setIsIncidentOpen(false)} className="px-3 py-1 border rounded-lg cursor-pointer">
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={isSubmittingIncident}
                      className="px-3 py-1 bg-amber-600 text-white font-bold rounded-lg disabled:opacity-60 cursor-pointer"
                    >
                      {isSubmittingIncident ? 'Submitting...' : 'Submit Incident'}
                    </button>
                  </div>
                </form>
              )
            )}
          </div>
        )}

        <button
          onClick={onClose}
          className="w-full py-2 bg-[#075C3B] text-white rounded-xl text-xs font-bold cursor-pointer"
        >
          Close Tracking
        </button>
      </div>
    </div>
  );
}
