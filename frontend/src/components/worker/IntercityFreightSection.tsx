'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Truck,
  Package,
  MapPin,
  DollarSign,
  ShieldCheck,
  AlertTriangle,
  RefreshCw,
  CheckCircle2,
  Snowflake,
  Scale,
  Clock,
  Loader2,
  X,
} from 'lucide-react';
import { logisticsApi } from '@/lib/logisticsApi';
import type { WorkerProfile } from '@/types/worker';

interface IntercityFreightSectionProps {
  profile: WorkerProfile | null | undefined;
  onRefreshDashboard?: () => void;
  onToast?: (msg: string) => void;
}

const NEXT_MILESTONE_ACTION: Record<string, { status: string; label: string } | null> = {
  SCHEDULED: { status: 'PICKUP_IN_PROGRESS', label: 'Dispatch to Farm Gate' },
  PICKUP_IN_PROGRESS: { status: 'LOADING', label: 'Arrive & Begin Loading' },
  LOADING: { status: 'READY_FOR_DISPATCH', label: 'Seal Cargo & Dispatch' },
  READY_FOR_DISPATCH: { status: 'IN_TRANSIT', label: 'Start Highway Transit' },
  IN_TRANSIT: { status: 'ARRIVED', label: 'Arrive at Destination Hub' },
  ARRIVED: { status: 'UNLOADING', label: 'Begin Offloading & Scale Check' },
  UNLOADING: null,
};

export function IntercityFreightSection({
  profile,
  onRefreshDashboard,
  onToast,
}: IntercityFreightSectionProps) {
  const [subTab, setSubTab] = useState<'available' | 'shipments' | 'earnings'>('available');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [availableShipments, setAvailableShipments] = useState<any[]>([]);
  const [availableMeta, setAvailableMeta] = useState<any>(null);
  const [myShipments, setMyShipments] = useState<any[]>([]);
  const [earningsData, setEarningsData] = useState<{ summary: any; settlements: any[] }>({
    summary: { totalEarned: 0, pendingSettlement: 0, eligibleForPayout: 0, heldDisputed: 0 },
    settlements: [],
  });

  // Inline modal states (avoid window.prompt)
  const [releaseModalShipment, setReleaseModalShipment] = useState<any | null>(null);
  const [releaseReason, setReleaseReason] = useState('');
  const [incidentModalShipment, setIncidentModalShipment] = useState<any | null>(null);
  const [incidentForm, setIncidentForm] = useState({
    type: 'DELAY',
    severity: 'MEDIUM',
    title: '',
    description: '',
    estimatedDelayHours: 2,
  });

  const isTruckType = profile ? ['PICKUP_TRUCK', 'TRUCK'].includes(profile.vehicleType) : false;
  const isVerified = profile?.verificationStatus === 'VERIFIED';

  const loadFreightData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [availRes, shipRes, earnRes] = await Promise.all([
        logisticsApi.getAvailableShipments().catch((err) => {
          throw err;
        }),
        logisticsApi.getWorkerShipments().catch(() => []),
        logisticsApi.getWorkerEarnings().catch(() => ({ summary: {}, settlements: [] })),
      ]);

      const availPayload = availRes?.data !== undefined ? availRes.data : availRes;
      setAvailableShipments(Array.isArray(availPayload) ? availPayload : []);
      setAvailableMeta(availRes?.meta || null);
      setMyShipments(Array.isArray(shipRes) ? shipRes : []);
      if (earnRes) {
        setEarningsData({
          summary: earnRes.summary || { totalEarned: 0, pendingSettlement: 0, eligibleForPayout: 0, heldDisputed: 0 },
          settlements: Array.isArray(earnRes.settlements) ? earnRes.settlements : [],
        });
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to load inter-city freight marketplace data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadFreightData();
  }, [loadFreightData]);

  const handleClaimShipment = async (shipmentId: string) => {
    setBusyId(shipmentId);
    setErrorMsg(null);
    try {
      await logisticsApi.acceptShipment(shipmentId);
      onToast?.('Inter-city freight shipment claimed! Proceed to Farm Gate Pickup.');
      setSubTab('shipments');
      await loadFreightData();
      onRefreshDashboard?.();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to claim inter-city shipment.');
    } finally {
      setBusyId(null);
    }
  };

  const handleAdvanceMilestone = async (shipmentId: string, nextStatus: string) => {
    setBusyId(shipmentId);
    setErrorMsg(null);
    try {
      await logisticsApi.updateMilestone(shipmentId, { status: nextStatus });
      onToast?.(`Shipment status updated to ${nextStatus.replace(/_/g, ' ')}.`);
      await loadFreightData();
      onRefreshDashboard?.();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to update shipment milestone.');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmPickup = async (shipmentId: string, pickup: any) => {
    setBusyId(pickup.id);
    setErrorMsg(null);
    try {
      await logisticsApi.confirmPickup(shipmentId, pickup.id, {
        collectedQuantityKg: Number(pickup.collectedQuantityKg || 0),
        cargoCondition: 'GOOD',
        notes: 'Weight & cargo quality verified at farm gate by truck worker.',
      });
      onToast?.(`Farm pickup Stop #${pickup.pickupSequence} confirmed!`);
      await loadFreightData();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to confirm farm gate pickup.');
    } finally {
      setBusyId(null);
    }
  };

  const handleReleaseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!releaseModalShipment) return;
    setBusyId(releaseModalShipment.id);
    try {
      await logisticsApi.rejectShipment(
        releaseModalShipment.id,
        releaseReason.trim() || 'Truck unavailable before pickup'
      );
      onToast?.(`Shipment #${releaseModalShipment.trackingNumber} released back to dispatch marketplace.`);
      setReleaseModalShipment(null);
      setReleaseReason('');
      await loadFreightData();
      onRefreshDashboard?.();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not release shipment.');
    } finally {
      setBusyId(null);
    }
  };

  const handleIncidentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!incidentModalShipment || !incidentForm.title.trim()) return;
    setBusyId(incidentModalShipment.id);
    try {
      await logisticsApi.reportIncident(incidentModalShipment.id, {
        type: incidentForm.type,
        severity: incidentForm.severity,
        title: incidentForm.title.trim(),
        description: incidentForm.description.trim() || undefined,
        estimatedDelayHours: Number(incidentForm.estimatedDelayHours || 0),
      });
      onToast?.('Highway incident reported to logistics control & buyer.');
      setIncidentModalShipment(null);
      setIncidentForm({ type: 'DELAY', severity: 'MEDIUM', title: '', description: '', estimatedDelayHours: 2 });
      await loadFreightData();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to submit highway incident report.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Vehicle Eligibility Banner */}
      <div className="bg-white dark:bg-[#0D2118] rounded-2xl border border-[#E3EDE6] dark:border-[#1E4130] p-5 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[#075C3B] dark:text-[#34D399]">
              <Truck className="w-4 h-4" /> Inter-City Bulk Freight &amp; Corridors
            </div>
            <h2 className="text-lg font-black text-[#0B3322] dark:text-[#EEFAF3] mt-0.5">
              Same Account — Filtered by Your Verified Vehicle &amp; Max Kg
            </h2>
            <p className="text-xs text-[#6B8B7B] dark:text-[#88B8A0] mt-0.5">
              Truck and Pickup delivery workers can haul both local jobs and long-haul inter-city shipments.
            </p>
          </div>
          <button
            onClick={loadFreightData}
            disabled={loading}
            className="self-start px-3.5 py-2 rounded-xl border border-[#D7E6DD] dark:border-[#1E4130] text-xs font-bold text-[#0B3322] dark:text-[#EEFAF3] hover:bg-[#F2F7F4] dark:hover:bg-[#12281E] flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh Loads
          </button>
        </div>

        {/* Capability Summary Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="p-3 rounded-xl bg-[#F7FAF8] dark:bg-[#12281E] border border-[#E8F0EB] dark:border-[#1E4130]">
            <span className="text-[#6B8B7B] dark:text-[#88B8A0] block">Registered Vehicle</span>
            <span className="font-bold text-[#0B3322] dark:text-[#EEFAF3]">
              {profile?.vehicleType?.replace(/_/g, ' ') || 'Not Set'}
            </span>
          </div>
          <div className="p-3 rounded-xl bg-[#F7FAF8] dark:bg-[#12281E] border border-[#E8F0EB] dark:border-[#1E4130]">
            <span className="text-[#6B8B7B] dark:text-[#88B8A0] block">Max Capacity</span>
            <span className="font-bold text-[#0B3322] dark:text-[#EEFAF3]">
              {profile?.vehicleCapacityKg ?? 0} kg ({profile?.usableCargoVolumeM3 ?? Math.max(1, Number((((profile?.vehicleCapacityKg || 0) / 180)).toFixed(1)))} m³)
            </span>
          </div>
          <div className="p-3 rounded-xl bg-[#F7FAF8] dark:bg-[#12281E] border border-[#E8F0EB] dark:border-[#1E4130]">
            <span className="text-[#6B8B7B] dark:text-[#88B8A0] block">Cold-Chain Status</span>
            <span className={`font-bold flex items-center gap-1 ${profile?.hasRefrigeration ? 'text-cyan-600 dark:text-cyan-400' : 'text-[#0B3322] dark:text-[#EEFAF3]'}`}>
              {profile?.hasRefrigeration ? <><Snowflake className="w-3.5 h-3.5" /> Reefer Equipped</> : 'Dry Cargo Only'}
            </span>
          </div>
          <div className="p-3 rounded-xl bg-[#F7FAF8] dark:bg-[#12281E] border border-[#E8F0EB] dark:border-[#1E4130]">
            <span className="text-[#6B8B7B] dark:text-[#88B8A0] block">Inter-City Clearance</span>
            <span className={`font-bold flex items-center gap-1 ${isVerified && isTruckType ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
              {isVerified && isTruckType ? (
                <><ShieldCheck className="w-3.5 h-3.5" /> Eligible</>
              ) : !isVerified ? (
                <><Clock className="w-3.5 h-3.5" /> Pending Verification</>
              ) : (
                <><AlertTriangle className="w-3.5 h-3.5" /> Truck Needed</>
              )}
            </span>
          </div>
        </div>

        {!isTruckType && (
          <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 mt-0.5" />
            <div>
              <strong>Local Courier Vehicle Active ({profile?.vehicleType || 'Unset'}):</strong> Only accounts verified with a <strong>Pickup Truck</strong> or <strong>Heavy Truck</strong> can claim inter-city bulk freight corridors. Update your vehicle (if pending) or contact administrator support to upgrade your registered fleet vehicle.
            </div>
          </div>
        )}
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-700 dark:text-rose-300 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Sub-navigation tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'available', label: `Open Corridor Loads (${availableShipments.length})`, icon: Package },
          { id: 'shipments', label: `My Freight Runs (${myShipments.length})`, icon: Truck },
          { id: 'earnings', label: `Freight Settlements`, icon: DollarSign },
        ].map((t) => {
          const Icon = t.icon;
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setSubTab(t.id as any)}
              className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                active
                  ? 'bg-[#075C3B] text-white shadow-sm'
                  : 'bg-white dark:bg-[#0D2118] border border-[#E3EDE6] dark:border-[#1E4130] text-[#375747] dark:text-[#A2C2B5]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: AVAILABLE OPEN CORRIDOR SHIPMENTS */}
      {subTab === 'available' && (
        <div className="space-y-4">
          {loading ? (
            <div className="p-10 text-center bg-white dark:bg-[#0D2118] rounded-2xl border border-[#E3EDE6] dark:border-[#1E4130]">
              <Loader2 className="w-6 h-6 animate-spin text-[#075C3B] mx-auto" />
              <p className="text-xs text-[#6B8B7B] mt-2">Checking available inter-city freight corridors...</p>
            </div>
          ) : !availableMeta?.workerVerified && availableMeta?.verificationStatus ? (
            <div className="p-6 rounded-2xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200">
              {availableMeta.message || 'Your delivery worker verification is pending administrator approval.'}
            </div>
          ) : availableShipments.length === 0 ? (
            <div className="p-10 text-center bg-white dark:bg-[#0D2118] rounded-2xl border border-[#E3EDE6] dark:border-[#1E4130]">
              <Package className="w-8 h-8 text-[#6B8B7B] mx-auto mb-2 opacity-60" />
              <p className="text-sm font-bold text-[#0B3322] dark:text-[#EEFAF3]">No Open Inter-City Shipments Right Now</p>
              <p className="text-xs text-[#6B8B7B] mt-1">
                Confirmed buyer inter-city bulk orders will appear here with fixed guaranteed payout.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {availableShipments.map((s) => (
                <div key={s.id} className="bg-white dark:bg-[#0D2118] rounded-2xl border border-[#E3EDE6] dark:border-[#1E4130] p-5 space-y-3 text-xs shadow-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="font-mono font-black text-sm text-[#0B3322] dark:text-[#EEFAF3]">
                        #{s.trackingNumber}
                      </span>
                      <div className="font-bold text-[#075C3B] dark:text-[#34D399] mt-0.5 flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5" />
                        {s.originCityName || 'Origin Hub'} &rarr; {s.destinationCityName || 'Destination Hub'}
                      </div>
                    </div>
                    <span className="px-2.5 py-1 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 font-black whitespace-nowrap">
                      ETB {Number(s.totalTransportCost || 0).toLocaleString()}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 bg-[#F7FAF8] dark:bg-[#12281E] p-3 rounded-xl">
                    <div>
                      <span className="text-[10px] text-[#6B8B7B] block">Payload Weight</span>
                      <span className="font-bold">{s.totalCargoWeightKg} kg</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-[#6B8B7B] block">Cargo Volume</span>
                      <span className="font-bold">{s.totalCargoVolumeM3} m³</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-[#6B8B7B] block">Pickup Stops</span>
                      <span className="font-bold">{s.pickups?.length || 1} farm(s)</span>
                    </div>
                  </div>

                  {s.requiresColdChain && (
                    <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-cyan-100 dark:bg-cyan-950/60 text-cyan-800 dark:text-cyan-300">
                      <Snowflake className="w-3 h-3" /> Cold-Chain Refrigeration Required
                    </div>
                  )}

                  {s.vehicleCompatibilityHint && (
                    <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 font-semibold">
                      {s.vehicleCompatibilityHint}
                    </div>
                  )}

                  <button
                    onClick={() => handleClaimShipment(s.id)}
                    disabled={!s.isCompatibleWithVehicle || busyId === s.id}
                    className="w-full py-2.5 rounded-xl bg-[#075C3B] hover:bg-[#05462D] disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold transition-colors cursor-pointer flex items-center justify-center gap-2"
                  >
                    {busyId === s.id ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4" />
                    )}
                    <span>{s.isCompatibleWithVehicle ? 'Claim Inter-City Freight Load' : 'Vehicle Specs Incompatible'}</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: MY ASSIGNED INTER-CITY FREIGHT RUNS */}
      {subTab === 'shipments' && (
        <div className="space-y-4">
          {myShipments.length === 0 ? (
            <div className="p-10 text-center bg-white dark:bg-[#0D2118] rounded-2xl border border-[#E3EDE6] dark:border-[#1E4130]">
              <Truck className="w-8 h-8 text-[#6B8B7B] mx-auto mb-2 opacity-60" />
              <p className="text-sm font-bold text-[#0B3322] dark:text-[#EEFAF3]">No Claimed Inter-City Freight Runs</p>
              <p className="text-xs text-[#6B8B7B] mt-1">Claim a corridor shipment from Open Corridor Loads when ready.</p>
            </div>
          ) : (
            myShipments.map((s) => {
              const nextMilestone = NEXT_MILESTONE_ACTION[s.status];
              const canRelease = ['SCHEDULED', 'PICKUP_IN_PROGRESS', 'FAILED'].includes(s.status);
              const canReportIncident = !['DELIVERED', 'PARTIALLY_DELIVERED', 'CANCELLED'].includes(s.status);

              return (
                <div key={s.id} className="bg-white dark:bg-[#0D2118] rounded-2xl border border-[#E3EDE6] dark:border-[#1E4130] p-5 space-y-4 text-xs shadow-xs">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-black text-sm">#{s.trackingNumber}</span>
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                          {s.status.replace(/_/g, ' ')}
                        </span>
                      </div>
                      <div className="font-bold text-[#075C3B] dark:text-[#34D399] mt-1">
                        {s.originCityName} &rarr; {s.destinationCityName} · {s.totalCargoWeightKg} kg ({s.totalCargoVolumeM3} m³)
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[10px] text-[#6B8B7B]">Fixed Freight Value</div>
                      <div className="font-black text-sm text-[#075C3B] dark:text-[#34D399]">
                        ETB {Number(s.totalTransportCost || 0).toLocaleString()}
                      </div>
                    </div>
                  </div>

                  {/* Farm Gate Pickups */}
                  {Array.isArray(s.pickups) && s.pickups.length > 0 && (
                    <div className="space-y-2 bg-[#F7FAF8] dark:bg-[#12281E] p-3.5 rounded-xl border border-[#E8F0EB] dark:border-[#1E4130]">
                      <div className="font-bold text-[#0B3322] dark:text-[#EEFAF3] flex items-center gap-1.5">
                        <Scale className="w-3.5 h-3.5 text-[#075C3B]" /> Farm Gate Pickups ({s.pickups.length})
                      </div>
                      {s.pickups.map((p: any) => (
                        <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E8F0EB] dark:border-[#1E4130] first:border-t-0 first:pt-0">
                          <div>
                            <span className="font-bold">Stop #{p.pickupSequence}:</span> {p.pickupAddress} ·{' '}
                            <strong>{p.collectedQuantityKg} kg</strong>
                          </div>
                          {p.driverConfirmed ? (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                              Worker Loaded
                            </span>
                          ) : (
                            <button
                              onClick={() => handleConfirmPickup(s.id, p)}
                              disabled={busyId === p.id}
                              className="px-3 py-1 rounded-lg bg-[#075C3B] text-white font-bold cursor-pointer"
                            >
                              {busyId === p.id ? 'Confirming...' : 'Confirm Gate Scale & Load'}
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {s.status === 'UNLOADING' && (
                    <div className="p-3 rounded-xl bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800 text-indigo-900 dark:text-indigo-200">
                      Buyer must enter their private <strong>6-digit Delivery OTP</strong> alongside received scale weight to complete final delivery and unlock carrier settlement.
                    </div>
                  )}

                  {/* Actions */}
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#E8F0EB] dark:border-[#1E4130]">
                    {nextMilestone && (
                      <button
                        onClick={() => handleAdvanceMilestone(s.id, nextMilestone.status)}
                        disabled={busyId === s.id}
                        className="px-4 py-2 rounded-xl bg-[#075C3B] hover:bg-[#05462D] text-white font-bold cursor-pointer"
                      >
                        {busyId === s.id ? 'Updating...' : nextMilestone.label}
                      </button>
                    )}
                    {canReportIncident && (
                      <button
                        onClick={() => setIncidentModalShipment(s)}
                        className="px-3.5 py-2 rounded-xl border border-amber-300 text-amber-700 dark:text-amber-300 font-bold cursor-pointer"
                      >
                        Report Delay / Incident
                      </button>
                    )}
                    {canRelease && (
                      <button
                        onClick={() => setReleaseModalShipment(s)}
                        className="px-3.5 py-2 rounded-xl border border-rose-300 text-rose-600 dark:text-rose-400 font-bold cursor-pointer"
                      >
                        Release Load
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* TAB 3: FREIGHT SETTLEMENTS */}
      {subTab === 'earnings' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            {[
              { label: 'Settled Payouts', val: earningsData.summary?.totalEarned || 0, cls: 'text-emerald-700 dark:text-emerald-400' },
              { label: 'Eligible For Payout', val: earningsData.summary?.eligibleForPayout || 0, cls: 'text-[#075C3B] dark:text-[#34D399]' },
              { label: 'In-Transit Escrow', val: earningsData.summary?.pendingSettlement || 0, cls: 'text-amber-700 dark:text-amber-400' },
              { label: 'Disputed / On Hold', val: earningsData.summary?.heldDisputed || 0, cls: 'text-rose-600 dark:text-rose-400' },
            ].map((k, i) => (
              <div key={i} className="bg-white dark:bg-[#0D2118] border border-[#E3EDE6] dark:border-[#1E4130] rounded-2xl p-4">
                <span className="text-[#6B8B7B] block">{k.label}</span>
                <span className={`text-lg font-black mt-1 block ${k.cls}`}>ETB {Number(k.val).toLocaleString()}</span>
              </div>
            ))}
          </div>

          <div className="bg-white dark:bg-[#0D2118] border border-[#E3EDE6] dark:border-[#1E4130] rounded-2xl overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F7FAF8] dark:bg-[#12281E] text-[10px] uppercase font-bold text-[#6B8B7B]">
                <tr>
                  <th className="p-3.5">Shipment</th>
                  <th className="p-3.5">Corridor</th>
                  <th className="p-3.5">Gross Freight</th>
                  <th className="p-3.5">Net Worker Payout</th>
                  <th className="p-3.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8F0EB] dark:divide-[#1E4130]">
                {earningsData.settlements.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-6 text-center text-[#6B8B7B]">
                      No inter-city freight settlements recorded yet.
                    </td>
                  </tr>
                ) : (
                  earningsData.settlements.map((st) => (
                    <tr key={st.id}>
                      <td className="p-3.5 font-mono font-bold">#{st.shipment?.trackingNumber || 'N/A'}</td>
                      <td className="p-3.5">
                        {st.shipment?.originCityName || '-'} &rarr; {st.shipment?.destinationCityName || '-'}
                      </td>
                      <td className="p-3.5">ETB {Number(st.transportAmount || 0).toLocaleString()}</td>
                      <td className="p-3.5 font-black">ETB {Number(st.netCarrierPayout || 0).toLocaleString()}</td>
                      <td className="p-3.5 font-bold">{st.status}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Release Drawer */}
      {releaseModalShipment && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs"
          onClick={() => setReleaseModalShipment(null)}
        >
          <div
            className="bg-white dark:bg-[#0D2118] max-w-md w-full h-full p-5 space-y-4 border-l border-[#E3EDE6] dark:border-[#1E4130] overflow-y-auto shadow-2xl animate-in slide-in-from-right duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-between items-center">
              <h3 className="font-bold text-sm">Release Load #{releaseModalShipment.trackingNumber}</h3>
              <button onClick={() => setReleaseModalShipment(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleReleaseSubmit} className="space-y-3 text-xs">
              <textarea
                required
                rows={3}
                value={releaseReason}
                onChange={(e) => setReleaseReason(e.target.value)}
                placeholder="Explain why you are releasing this load prior to dispatch..."
                className="w-full p-2.5 rounded-xl border border-[#D7E6DD] dark:border-[#1E4130] bg-[#F7FAF8] dark:bg-[#12281E]"
              />
              <button type="submit" disabled={busyId === releaseModalShipment.id} className="w-full py-2.5 rounded-xl bg-rose-600 text-white font-bold cursor-pointer">
                Confirm Release to Marketplace
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Incident Drawer */}
      {incidentModalShipment && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs"
          onClick={() => setIncidentModalShipment(null)}
        >
          <div
            className="bg-white dark:bg-[#0D2118] max-w-md w-full h-full p-5 space-y-4 border-l border-[#E3EDE6] dark:border-[#1E4130] overflow-y-auto shadow-2xl animate-in slide-in-from-right duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-between items-center">
              <h3 className="font-bold text-sm">Report Highway Incident (#{incidentModalShipment.trackingNumber})</h3>
              <button onClick={() => setIncidentModalShipment(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleIncidentSubmit} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={incidentForm.type}
                  onChange={(e) => setIncidentForm({ ...incidentForm, type: e.target.value })}
                  className="p-2.5 rounded-xl border border-[#D7E6DD] dark:border-[#1E4130] bg-[#F7FAF8] dark:bg-[#12281E]"
                >
                  <option value="DELAY">Road / Traffic Delay</option>
                  <option value="MECHANICAL">Mechanical Issue</option>
                  <option value="WEATHER">Weather Disrupt</option>
                  <option value="CHECKPOINT">Regulatory Checkpoint</option>
                </select>
                <select
                  value={incidentForm.severity}
                  onChange={(e) => setIncidentForm({ ...incidentForm, severity: e.target.value })}
                  className="p-2.5 rounded-xl border border-[#D7E6DD] dark:border-[#1E4130] bg-[#F7FAF8] dark:bg-[#12281E]"
                >
                  <option value="LOW">Low</option>
                  <option value="MEDIUM">Medium</option>
                  <option value="HIGH">High</option>
                  <option value="CRITICAL">Critical</option>
                </select>
              </div>
              <input
                required
                placeholder="Incident Title (e.g. Modjo Highway Bridge Delay)"
                value={incidentForm.title}
                onChange={(e) => setIncidentForm({ ...incidentForm, title: e.target.value })}
                className="w-full p-2.5 rounded-xl border border-[#D7E6DD] dark:border-[#1E4130] bg-[#F7FAF8] dark:bg-[#12281E]"
              />
              <input
                type="number"
                min={0}
                placeholder="Estimated Delay (hours)"
                value={incidentForm.estimatedDelayHours}
                onChange={(e) => setIncidentForm({ ...incidentForm, estimatedDelayHours: Number(e.target.value) })}
                className="w-full p-2.5 rounded-xl border border-[#D7E6DD] dark:border-[#1E4130] bg-[#F7FAF8] dark:bg-[#12281E]"
              />
              <textarea
                rows={2}
                placeholder="Additional details for operations dispatch & buyer..."
                value={incidentForm.description}
                onChange={(e) => setIncidentForm({ ...incidentForm, description: e.target.value })}
                className="w-full p-2.5 rounded-xl border border-[#D7E6DD] dark:border-[#1E4130] bg-[#F7FAF8] dark:bg-[#12281E]"
              />
              <button type="submit" disabled={busyId === incidentModalShipment.id} className="w-full py-2.5 rounded-xl bg-amber-600 text-white font-bold cursor-pointer">
                Submit Highway Incident Alert
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
