'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  XCircle,
  AlertCircle,
  RefreshCw,
  ShieldCheck,
  Building2,
  Truck,
  DollarSign,
  Layers,
  Plus,
  Snowflake,
  FileText,
  X,
  AlertTriangle,
  Sliders,
  Calendar,
  Download,
  ExternalLink,
  History,
} from 'lucide-react';
import {
  logisticsApi,
  VEHICLE_CATEGORIES,
  VEHICLE_CATEGORY_LABELS,
} from '@/lib/logisticsApi';
import { adminApi } from '@/lib/adminApi';
import { ActionDialogModal } from '@/components/ui/ActionDialogModal';

type AdminTab =
  | 'overview'
  | 'approvals'
  | 'shipments'
  | 'consolidation'
  | 'providers'
  | 'vehicles'
  | 'rates'
  | 'disputes'
  | 'reports';

export default function AdminIntercityLogisticsPage() {
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [overview, setOverview] = useState<any | null>(null);
  const [approvals, setApprovals] = useState<any[]>([]);
  const [routes, setRoutes] = useState<any[]>([]);
  const [shipments, setShipments] = useState<any[]>([]);
  const [shipSearch, setShipSearch] = useState('');
  const [shipStatusFilter, setShipStatusFilter] = useState('ALL');
  const [providers, setProviders] = useState<any[]>([]);
  const [providerFilter, setProviderFilter] = useState('ALL');
  const [vehicles, setVehicles] = useState<any[]>([]);
  const [rates, setRates] = useState<any[]>([]);
  const [policyForm, setPolicyForm] = useState<any>({
    intercityDistanceThresholdKm: 100,
    adminApprovalWeightThresholdKg: 10000,
    adminApprovalOrderValueThreshold: 250000,
    platformLogisticsCommissionPct: 5,
    quotationExpiryMinutes: 30,
    reservationExpiryMinutes: 30,
    otpMaxAttempts: 5,
    defaultAllocationStrategy: 'WEIGHT_PROPORTIONAL',
    enableConsolidatedIntercity: true,
  });

  // Consolidation state
  const [candidates, setCandidates] = useState<{ orders: any[]; suggestedCorridors: any[] }>({
    orders: [],
    suggestedCorridors: [],
  });
  const [selectedOrderIds, setSelectedOrderIds] = useState<string[]>([]);
  const [allocationStrategy, setAllocationStrategy] = useState<'WEIGHT_PROPORTIONAL' | 'VOLUME_PROPORTIONAL' | 'HYBRID'>('WEIGHT_PROPORTIONAL');
  const [consolidationEval, setConsolidationEval] = useState<any | null>(null);
  const [promptDialog, setPromptDialog] = useState<{
    title: string;
    description: string;
    defaultValue: string;
    danger?: boolean;
    onSubmit: (note: string) => Promise<void>;
  } | null>(null);

  // Disputes, incidents, settlements, reports
  const [disputeData, setDisputeData] = useState<{ disputes: any[]; incidents: any[]; settlements: any[] }>({
    disputes: [],
    incidents: [],
    settlements: [],
  });
  const [reportData, setReportData] = useState<any | null>(null);

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);

  // Modals
  const [isRateModalOpen, setIsRateModalOpen] = useState(false);
  const [editingRateId, setEditingRateId] = useState<string | null>(null);
  const [rateForm, setRateForm] = useState({
    name: '',
    description: '',
    vehicleCategory: 'MEDIUM_TRUCK_ISUZU_5T',
    originCityName: '',
    destinationCityName: '',
    minDistanceKm: 0,
    maxDistanceKm: '',
    basePickupFee: 1400,
    ratePerKm: 42,
    ratePerKg: 1.2,
    ratePerM3: 110,
    additionalPickupFee: 450,
    loadingUnloadingFee: 500,
    coldChainMultiplier: 1.0,
    isActive: true,
    changeReason: '',
  });

  const [assignModal, setAssignModal] = useState<any | null>(null);
  const [assignForm, setAssignForm] = useState({ providerId: '', vehicleId: '', driverId: '' });

  const [rescheduleModal, setRescheduleModal] = useState<any | null>(null);
  const [rescheduleForm, setRescheduleForm] = useState({ scheduledPickupDate: '', estimatedArrivalDate: '', reason: '' });

  const [disputeModal, setDisputeModal] = useState<any | null>(null);
  const [disputeResolution, setDisputeResolution] = useState({
    decision: 'PARTIAL_REFUND' as 'RELEASE_PAYOUT' | 'PARTIAL_REFUND' | 'FULL_REFUND',
    refundAmount: 0,
    resolutionNotes: '',
  });

  const notify = (msg: string, type: 'success' | 'error' = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 4500);
  };

  const loadAll = useCallback(async () => {
    try {
      setLoading(true);
      const [ov, appRes, routeRes, shipRes, provRes, vehRes, rateRes, polRes, candRes, dispRes, repRes] =
        await Promise.all([
          logisticsApi.getAdminOverview().catch(() => null),
          adminApi.getIntercityApprovals().catch(() => []),
          adminApi.getIntercityRoutes().catch(() => []),
          logisticsApi.getAdminShipments({ status: shipStatusFilter, search: shipSearch }).catch(() => []),
          logisticsApi.getAdminProviders({ status: providerFilter }).catch(() => []),
          logisticsApi.getAdminVehicles().catch(() => []),
          logisticsApi.getAdminRates().catch(() => []),
          logisticsApi.getAdminPolicies().catch(() => null),
          logisticsApi.getConsolidationCandidates().catch(() => ({ orders: [], suggestedCorridors: [] })),
          logisticsApi.getAdminDisputes().catch(() => ({ disputes: [], incidents: [], settlements: [] })),
          logisticsApi.getAdminReports().catch(() => null),
        ]);

      setOverview(ov);
      setApprovals(Array.isArray(appRes) ? appRes : []);
      setRoutes(Array.isArray(routeRes) ? routeRes : []);
      setShipments(Array.isArray(shipRes) ? shipRes : []);
      setProviders(Array.isArray(provRes) ? provRes : []);
      setVehicles(Array.isArray(vehRes) ? vehRes : []);
      setRates(Array.isArray(rateRes) ? rateRes : []);
      if (polRes) setPolicyForm(polRes);
      if (candRes && Array.isArray(candRes.orders)) setCandidates(candRes);
      if (dispRes) setDisputeData(dispRes);
      setReportData(repRes);
    } catch (err: any) {
      notify(err?.message || 'Error refreshing logistics data.', 'error');
    } finally {
      setLoading(false);
    }
  }, [shipStatusFilter, shipSearch, providerFilter]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setBusy('policy');
      await logisticsApi.updateAdminPolicies(policyForm);
      notify('Platform inter-city logistics policies saved cleanly!');
      await loadAll();
    } catch (err: any) {
      notify(err?.message || 'Failed to update policies.', 'error');
    } finally {
      setBusy(null);
    }
  };

  const handleDecideApproval = (approvalId: string, decision: 'APPROVED' | 'REJECTED') => {
    setPromptDialog({
      title: `${decision === 'APPROVED' ? 'Approve' : 'Reject'} Inter-City Trade Request`,
      description: `Enter an administrative review note for this ${decision.toLowerCase()} decision.`,
      defaultValue: `Administrator ${decision.toLowerCase()} inter-city request`,
      danger: decision === 'REJECTED',
      onSubmit: async (notes) => {
        try {
          setBusy(approvalId);
          await adminApi.decideIntercityApproval(approvalId, decision, notes);
          notify(`Order approval marked ${decision}.`);
          setPromptDialog(null);
          await loadAll();
        } catch (err: any) {
          notify(err?.message || 'Failed to process order approval.', 'error');
        } finally {
          setBusy(null);
        }
      },
    });
  };

  const handleVerifyProvider = async (providerId: string, status: 'VERIFIED' | 'REJECTED' | 'SUSPENDED') => {
    if (status === 'VERIFIED') {
      try {
        setBusy(providerId);
        await logisticsApi.adminVerifyProvider(providerId, status, 'License & insurance verified');
        notify(`Transport provider marked ${status}.`);
        await loadAll();
      } catch (err: any) {
        notify(err?.message || 'Verification action failed.', 'error');
      } finally {
        setBusy(null);
      }
      return;
    }

    setPromptDialog({
      title: `Mark Transport Provider ${status}`,
      description: `Specify the compliance reason for marking this carrier ${status.toLowerCase()}.`,
      defaultValue: '',
      danger: true,
      onSubmit: async (note) => {
        try {
          setBusy(providerId);
          await logisticsApi.adminVerifyProvider(providerId, status, note);
          notify(`Transport provider marked ${status}.`);
          setPromptDialog(null);
          await loadAll();
        } catch (err: any) {
          notify(err?.message || 'Verification action failed.', 'error');
        } finally {
          setBusy(null);
        }
      },
    });
  };

  const handleVerifyVehicle = async (vehicleId: string, status: 'VERIFIED' | 'REJECTED' | 'SUSPENDED') => {
    try {
      setBusy(vehicleId);
      await logisticsApi.adminVerifyVehicle(vehicleId, status);
      notify(`Vehicle ${status.toLowerCase()}.`);
      await loadAll();
    } catch (err: any) {
      notify(err?.message || 'Vehicle verification failed.', 'error');
    } finally {
      setBusy(null);
    }
  };

  const openCreateRateModal = () => {
    setEditingRateId(null);
    setRateForm({
      name: '',
      description: '',
      vehicleCategory: 'MEDIUM_TRUCK_ISUZU_5T',
      originCityName: '',
      destinationCityName: '',
      minDistanceKm: 0,
      maxDistanceKm: '',
      basePickupFee: 1400,
      ratePerKm: 42,
      ratePerKg: 1.2,
      ratePerM3: 110,
      additionalPickupFee: 450,
      loadingUnloadingFee: 500,
      coldChainMultiplier: 1.0,
      isActive: true,
      changeReason: 'Admin created fixed tariff',
    });
    setIsRateModalOpen(true);
  };

  const openEditRateModal = (rate: any) => {
    setEditingRateId(rate.id);
    setRateForm({
      name: rate.name || '',
      description: rate.description || '',
      vehicleCategory: rate.vehicleCategory || 'MEDIUM_TRUCK_ISUZU_5T',
      originCityName: rate.originCityName || '',
      destinationCityName: rate.destinationCityName || '',
      minDistanceKm: Number(rate.minDistanceKm ?? 0),
      maxDistanceKm: rate.maxDistanceKm !== null && rate.maxDistanceKm !== undefined ? String(rate.maxDistanceKm) : '',
      basePickupFee: Number(rate.basePickupFee || 0),
      ratePerKm: Number(rate.ratePerKm || 0),
      ratePerKg: Number(rate.ratePerKg || 0),
      ratePerM3: Number(rate.ratePerM3 || 0),
      additionalPickupFee: Number(rate.additionalPickupFee || 0),
      loadingUnloadingFee: Number(rate.loadingUnloadingFee || 0),
      coldChainMultiplier: Number(rate.coldChainMultiplier || 1.0),
      isActive: Boolean(rate.isActive),
      changeReason: '',
    });
    setIsRateModalOpen(true);
  };

  const handleSaveRate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setBusy('save-rate');
      const payload = {
        ...rateForm,
        maxDistanceKm: rateForm.maxDistanceKm !== '' ? Number(rateForm.maxDistanceKm) : null,
        originCityName: rateForm.originCityName.trim() || null,
        destinationCityName: rateForm.destinationCityName.trim() || null,
      };
      if (editingRateId) {
        await logisticsApi.updateAdminRate(editingRateId, payload);
        notify('Rate updated & new immutable TransportRateVersion recorded!');
      } else {
        await logisticsApi.saveAdminRate(payload);
        notify('New Fixed-Price TransportRate rule published!');
      }
      setIsRateModalOpen(false);
      await loadAll();
    } catch (err: any) {
      notify(err?.message || 'Failed to save tariff rule.', 'error');
    } finally {
      setBusy(null);
    }
  };

  const handleToggleRateActive = async (rate: any) => {
    try {
      setBusy(rate.id);
      await logisticsApi.updateAdminRate(rate.id, {
        isActive: !rate.isActive,
        changeReason: `Toggled active state to ${!rate.isActive}`,
      });
      notify(`Rate "${rate.name}" ${!rate.isActive ? 'activated' : 'deactivated'}.`);
      await loadAll();
    } catch (err: any) {
      notify(err?.message || 'Failed to toggle rate status.', 'error');
    } finally {
      setBusy(null);
    }
  };

  const handleManualAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignModal) return;
    try {
      setBusy(assignModal.id);
      await logisticsApi.adminAssignShipment(assignModal.id, {
        providerId: assignForm.providerId,
        vehicleId: assignForm.vehicleId,
        driverId: assignForm.driverId || undefined,
      });
      notify(`Shipment #${assignModal.trackingNumber} assigned successfully!`);
      setAssignModal(null);
      await loadAll();
    } catch (err: any) {
      notify(err?.message || 'Assignment failed.', 'error');
    } finally {
      setBusy(null);
    }
  };

  const handleReschedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rescheduleModal) return;
    try {
      setBusy(rescheduleModal.id);
      await logisticsApi.adminRescheduleShipment(rescheduleModal.id, rescheduleForm);
      notify(`Schedule updated for #${rescheduleModal.trackingNumber}.`);
      setRescheduleModal(null);
      await loadAll();
    } catch (err: any) {
      notify(err?.message || 'Rescheduling failed.', 'error');
    } finally {
      setBusy(null);
    }
  };

  const handleEvaluateConsolidation = async () => {
    if (selectedOrderIds.length < 2) {
      notify('Select at least 2 compatible orders to evaluate corridor consolidation.', 'error');
      return;
    }
    try {
      setBusy('eval-consol');
      const res = await logisticsApi.evaluateConsolidation(selectedOrderIds, allocationStrategy);
      setConsolidationEval(res);
      if (!res.isEligible) notify(res.reason, 'error');
    } catch (err: any) {
      notify(err?.message || 'Failed to evaluate consolidation.', 'error');
    } finally {
      setBusy(null);
    }
  };

  const handleCreateConsolidatedShipment = async () => {
    try {
      setBusy('exec-consol');
      const shipment = await logisticsApi.adminConsolidate(selectedOrderIds, allocationStrategy);
      notify(`Consolidated Shipment #${shipment.trackingNumber} created!`);
      setSelectedOrderIds([]);
      setConsolidationEval(null);
      await loadAll();
    } catch (err: any) {
      notify(err?.message || 'Failed to create consolidated shipment.', 'error');
    } finally {
      setBusy(null);
    }
  };

  const handleResolveDispute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!disputeModal) return;
    try {
      setBusy(disputeModal.id);
      await logisticsApi.resolveDispute(disputeModal.id, disputeResolution);
      notify('Dispute resolved & settlement statuses updated!');
      setDisputeModal(null);
      await loadAll();
    } catch (err: any) {
      notify(err?.message || 'Dispute resolution failed.', 'error');
    } finally {
      setBusy(null);
    }
  };

  const handleResolveIncident = (incidentId: string) => {
    setPromptDialog({
      title: 'Resolve Transit Incident',
      description: 'Record administrative resolution notes for this roadside/transit exception.',
      defaultValue: 'Resolved by operations desk',
      onSubmit: async (notes) => {
        try {
          setBusy(incidentId);
          await logisticsApi.resolveIncident(incidentId, { status: 'RESOLVED', resolutionNotes: notes });
          notify('Incident marked RESOLVED.');
          setPromptDialog(null);
          await loadAll();
        } catch (err: any) {
          notify(err?.message || 'Failed to resolve incident.', 'error');
        } finally {
          setBusy(null);
        }
      },
    });
  };

  const handleSettlePayout = async (settlementId: string) => {
    try {
      setBusy(settlementId);
      await logisticsApi.settlePayout(settlementId, { notes: 'Settled from Admin Inter-City Control Center' });
      notify('Financial settlement marked SETTLED!');
      await loadAll();
    } catch (err: any) {
      notify(err?.message || 'Failed to settle payout.', 'error');
    } finally {
      setBusy(null);
    }
  };

  const exportReportsCsv = () => {
    if (!reportData) return;
    const rows = [
      ['Metric', 'Value'],
      ['Total Shipments', String(reportData.totalShipments)],
      ['Total Tonnage (Tons)', String(reportData.totalTonnageTons)],
      ['Freight Volume (ETB)', String(reportData.totalFreightVolumeETB)],
      ['Produce GMV (ETB)', String(reportData.totalProduceGmvETB)],
      ['Logistics Commission (ETB)', String(reportData.totalPlatformCommissionETB)],
      ['Consolidated Savings (ETB)', String(reportData.consolidatedSavingsETB)],
    ];
    const csv = rows.map((r) => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `agrimarket-intercity-report-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const verifiedProvidersList = providers.filter((p) => p.verificationStatus === 'VERIFIED');
  const selectedAssignProvider = verifiedProvidersList.find((p) => p.id === assignForm.providerId);

  return (
    <div className="min-h-screen bg-[#FAF8F5] dark:bg-[#07130D] text-[#1D2B22] dark:text-[#E6F4ED] p-4 sm:p-6 space-y-6 font-sans">
      {toast && (
        <div
          className={`fixed top-5 right-5 z-50 px-4 py-3 rounded-2xl shadow-2xl text-xs font-bold text-white flex items-center gap-2 ${
            toast.type === 'success' ? 'bg-emerald-600' : 'bg-rose-600'
          }`}
        >
          {toast.type === 'success' ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
          <span>{toast.msg}</span>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-[#0B1E15] border border-[#DEECE2] dark:border-[#1A3F2E] rounded-2xl p-5 shadow-xs">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
            <Truck className="w-4 h-4" /> Inter-City Trade &amp; Bulk Logistics (V1 Fixed-Price)
          </div>
          <h1 className="text-xl sm:text-2xl font-black mt-0.5">Logistics Control Center</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/dashboard/superadmin/routes"
            className="px-3.5 py-2 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] text-xs font-bold flex items-center gap-1.5 hover:bg-emerald-50 dark:hover:bg-white/5"
          >
            <ExternalLink className="w-3.5 h-3.5" /> Corridor Routes Matrix
          </Link>
          <button
            onClick={loadAll}
            className="px-3.5 py-2 rounded-xl bg-[#075C3B] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex overflow-x-auto gap-1.5 pb-1">
        {[
          { id: 'overview', label: 'Overview & Policies' },
          { id: 'approvals', label: `Order Approvals (${approvals.filter((a) => a.status === 'PENDING').length})` },
          { id: 'shipments', label: `Shipments (${shipments.length})` },
          { id: 'consolidation', label: `Consolidation (${candidates.orders.length})` },
          { id: 'providers', label: `Providers (${overview?.pendingProviders || 0} Pending)` },
          { id: 'vehicles', label: `Vehicles (${vehicles.length})` },
          { id: 'rates', label: `Pricing Matrix (${rates.length})` },
          { id: 'disputes', label: `Disputes & Settlements (${(disputeData.disputes?.length || 0) + (disputeData.incidents?.length || 0)})` },
          { id: 'reports', label: 'Reports' },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setActiveTab(t.id as AdminTab)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
              activeTab === t.id
                ? 'bg-[#075C3B] text-white shadow-sm'
                : 'bg-white dark:bg-[#0B1E15] border border-[#DEECE2] dark:border-[#1A3F2E] text-[#4C725E] dark:text-[#90B8A3]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* 1. OVERVIEW & LOGISTICS POLICY SETTINGS */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: 'Active Shipments', val: overview?.activeShipments ?? 0, icon: Truck },
              { label: 'Delivered Runs', val: overview?.deliveredShipments ?? 0, icon: CheckCircle2 },
              { label: 'Pending Carrier Reviews', val: overview?.pendingProviders ?? 0, icon: Building2 },
              { label: 'Open Disputes / Incidents', val: (overview?.openDisputes ?? 0) + (overview?.openIncidents ?? 0), icon: AlertTriangle },
            ].map((k, idx) => (
              <div key={idx} className="bg-white dark:bg-[#0B1E15] border border-[#DEECE2] dark:border-[#1A3F2E] rounded-2xl p-5">
                <div className="flex justify-between text-xs font-bold text-[#4C725E]">
                  <span>{k.label}</span>
                  <k.icon className="w-4 h-4 text-emerald-600" />
                </div>
                <div className="text-2xl font-black mt-2">{k.val}</div>
              </div>
            ))}
          </div>

          <form onSubmit={handleSavePolicy} className="bg-white dark:bg-[#0B1E15] border border-[#DEECE2] dark:border-[#1A3F2E] rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-bold text-base flex items-center gap-2">
                  <Sliders className="w-4 h-4 text-emerald-600" /> Configurable V1 Inter-City Logistics Policies
                </h2>
                <p className="text-xs text-[#4C725E]">Controls classification distance thresholds, approval gates, commission %, quotation windows, and OTP limits.</p>
              </div>
              <button type="submit" disabled={busy === 'policy'} className="px-4 py-2 rounded-xl bg-[#075C3B] text-white text-xs font-bold cursor-pointer">
                Save Policy
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
              <div>
                <label className="block font-bold mb-1">Inter-City Distance Threshold (km)</label>
                <input type="number" value={policyForm.intercityDistanceThresholdKm} onChange={(e) => setPolicyForm({ ...policyForm, intercityDistanceThresholdKm: Number(e.target.value) })} className="w-full p-2.5 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] bg-[#FAF8F5] dark:bg-[#07130D]" />
              </div>
              <div>
                <label className="block font-bold mb-1">Admin Approval Weight Gate (kg)</label>
                <input type="number" value={policyForm.adminApprovalWeightThresholdKg} onChange={(e) => setPolicyForm({ ...policyForm, adminApprovalWeightThresholdKg: Number(e.target.value) })} className="w-full p-2.5 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] bg-[#FAF8F5] dark:bg-[#07130D]" />
              </div>
              <div>
                <label className="block font-bold mb-1">Logistics Commission (%)</label>
                <input type="number" step="0.5" value={policyForm.platformLogisticsCommissionPct} onChange={(e) => setPolicyForm({ ...policyForm, platformLogisticsCommissionPct: Number(e.target.value) })} className="w-full p-2.5 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] bg-[#FAF8F5] dark:bg-[#07130D]" />
              </div>
              <div>
                <label className="block font-bold mb-1">Quotation Validity (Minutes)</label>
                <input type="number" value={policyForm.quotationExpiryMinutes} onChange={(e) => setPolicyForm({ ...policyForm, quotationExpiryMinutes: Number(e.target.value) })} className="w-full p-2.5 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] bg-[#FAF8F5] dark:bg-[#07130D]" />
              </div>
              <div>
                <label className="block font-bold mb-1">Stock Reservation Expiry (Min)</label>
                <input type="number" value={policyForm.reservationExpiryMinutes} onChange={(e) => setPolicyForm({ ...policyForm, reservationExpiryMinutes: Number(e.target.value) })} className="w-full p-2.5 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] bg-[#FAF8F5] dark:bg-[#07130D]" />
              </div>
              <div>
                <label className="block font-bold mb-1">OTP Brute-Force Limit</label>
                <input type="number" value={policyForm.otpMaxAttempts} onChange={(e) => setPolicyForm({ ...policyForm, otpMaxAttempts: Number(e.target.value) })} className="w-full p-2.5 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] bg-[#FAF8F5] dark:bg-[#07130D]" />
              </div>
              <div>
                <label className="block font-bold mb-1">Default Cost Allocation</label>
                <select value={policyForm.defaultAllocationStrategy} onChange={(e) => setPolicyForm({ ...policyForm, defaultAllocationStrategy: e.target.value })} className="w-full p-2.5 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] bg-[#FAF8F5] dark:bg-[#07130D]">
                  <option value="WEIGHT_PROPORTIONAL">Weight Proportional</option>
                  <option value="VOLUME_PROPORTIONAL">Volume Proportional</option>
                  <option value="HYBRID">Hybrid (50% Weight + 50% Vol)</option>
                </select>
              </div>
              <label className="flex items-center gap-2 font-bold pt-5">
                <input type="checkbox" checked={Boolean(policyForm.enableConsolidatedIntercity)} onChange={(e) => setPolicyForm({ ...policyForm, enableConsolidatedIntercity: e.target.checked })} />
                Enable Shared Corridor Consolidation
              </label>
            </div>
          </form>
        </div>
      )}

      {/* 2. ORDER APPROVALS QUEUE */}
      {activeTab === 'approvals' && (
        <div className="bg-white dark:bg-[#0B1E15] border border-[#DEECE2] dark:border-[#1A3F2E] rounded-2xl overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#FAF8F5] dark:bg-[#07130D] border-b border-[#DEECE2] dark:border-[#1A3F2E] text-[10px] uppercase font-bold text-[#4C725E]">
              <tr>
                <th className="p-4">Order</th>
                <th className="p-4">Buyer</th>
                <th className="p-4">Corridor</th>
                <th className="p-4">Amount</th>
                <th className="p-4">Status</th>
                <th className="p-4 text-right">Review Decision</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DEECE2] dark:divide-[#1A3F2E]">
              {approvals.length === 0 ? (
                <tr><td colSpan={6} className="p-8 text-center text-[#4C725E]">No inter-city approval requests in queue.</td></tr>
              ) : (
                approvals.map((a) => (
                  <tr key={a.id}>
                    <td className="p-4 font-bold">{a.productSummary}<div className="text-[10px] font-mono text-[#4C725E]">#{a.orderId.slice(-6).toUpperCase()}</div></td>
                    <td className="p-4">{a.buyerName}</td>
                    <td className="p-4">{a.originCity} &rarr; {a.destinationCity}</td>
                    <td className="p-4 font-black">{a.totalAmountFormatted}</td>
                    <td className="p-4"><span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">{a.status}</span></td>
                    <td className="p-4 text-right space-x-2">
                      {a.status === 'PENDING' && (
                        <>
                          <button onClick={() => handleDecideApproval(a.id, 'APPROVED')} disabled={busy === a.id} className="px-3 py-1 rounded-lg bg-emerald-600 text-white font-bold cursor-pointer">Approve</button>
                          <button onClick={() => handleDecideApproval(a.id, 'REJECTED')} disabled={busy === a.id} className="px-3 py-1 rounded-lg bg-rose-600 text-white font-bold cursor-pointer">Reject</button>
                        </>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* 3. SHIPMENTS CONTROL & ASSIGNMENT */}
      {activeTab === 'shipments' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <input
              placeholder="Search tracking #, origin or destination city..."
              value={shipSearch}
              onChange={(e) => setShipSearch(e.target.value)}
              className="flex-1 px-4 py-2 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] bg-white dark:bg-[#0B1E15] text-xs"
            />
            <select
              value={shipStatusFilter}
              onChange={(e) => setShipStatusFilter(e.target.value)}
              className="px-4 py-2 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] bg-white dark:bg-[#0B1E15] text-xs font-bold"
            >
              {['ALL', 'REQUESTED', 'SCHEDULED', 'PICKUP_IN_PROGRESS', 'LOADING', 'READY_FOR_DISPATCH', 'IN_TRANSIT', 'ARRIVED', 'UNLOADING', 'DELIVERED', 'PARTIALLY_DELIVERED', 'FAILED', 'CANCELLED'].map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>

          <div className="bg-white dark:bg-[#0B1E15] border border-[#DEECE2] dark:border-[#1A3F2E] rounded-2xl overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FAF8F5] dark:bg-[#07130D] border-b border-[#DEECE2] dark:border-[#1A3F2E] text-[10px] uppercase font-bold text-[#4C725E]">
                <tr>
                  <th className="p-4">Waybill</th>
                  <th className="p-4">Corridor &amp; Cargo</th>
                  <th className="p-4">Carrier &amp; Vehicle</th>
                  <th className="p-4">Transport Total</th>
                  <th className="p-4">Status</th>
                  <th className="p-4 text-right">Dispatch Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DEECE2] dark:divide-[#1A3F2E]">
                {shipments.length === 0 ? (
                  <tr><td colSpan={6} className="p-8 text-center text-[#4C725E]">No shipments match current filter.</td></tr>
                ) : (
                  shipments.map((s) => (
                    <tr key={s.id}>
                      <td className="p-4 font-mono font-bold">#{s.trackingNumber}<div className="text-[10px] text-[#4C725E] font-sans">{s.shipmentOrders?.length || 1} order(s)</div></td>
                      <td className="p-4">
                        <div className="font-bold">{s.originCityName || 'Origin'} &rarr; {s.destinationCityName || 'Destination'}</div>
                        <div className="text-[11px] text-[#4C725E]">{s.totalCargoWeightKg} kg · {VEHICLE_CATEGORY_LABELS[s.requiredCategory] || s.requiredCategory}</div>
                      </td>
                      <td className="p-4">
                        {s.provider ? (
                          <div>
                            <div className="font-bold">{s.provider.companyName}</div>
                            <div className="text-[11px] font-mono text-[#4C725E]">{s.vehicle?.plateNumber || 'No plate'}</div>
                          </div>
                        ) : (
                          <span className="text-amber-600 font-bold">Unassigned</span>
                        )}
                      </td>
                      <td className="p-4 font-black">ETB {Number(s.totalTransportCost).toLocaleString()}</td>
                      <td className="p-4"><span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">{s.status}</span></td>
                      <td className="p-4 text-right space-x-1.5 whitespace-nowrap">
                        <button
                          onClick={() => {
                            setAssignModal(s);
                            setAssignForm({
                              providerId: s.assignedProviderId || verifiedProvidersList[0]?.id || '',
                              vehicleId: s.assignedVehicleId || '',
                              driverId: s.assignedDriverId || '',
                            });
                          }}
                          className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white font-bold cursor-pointer"
                        >
                          {s.assignedVehicleId ? 'Reassign' : 'Assign Truck'}
                        </button>
                        <button
                          onClick={() => {
                            setRescheduleModal(s);
                            setRescheduleForm({
                              scheduledPickupDate: s.scheduledPickupDate ? new Date(s.scheduledPickupDate).toISOString().slice(0, 16) : '',
                              estimatedArrivalDate: s.estimatedArrivalDate ? new Date(s.estimatedArrivalDate).toISOString().slice(0, 16) : '',
                              reason: '',
                            });
                          }}
                          className="px-2.5 py-1 rounded-lg border border-[#DEECE2] dark:border-[#1A3F2E] font-bold cursor-pointer"
                        >
                          Schedule
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 4. CORRIDOR CONSOLIDATION */}
      {activeTab === 'consolidation' && (
        <div className="space-y-5">
          {candidates.suggestedCorridors.length > 0 && (
            <div className="bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-2xl p-4 space-y-2">
              <div className="text-xs font-black text-emerald-800 dark:text-emerald-300">Suggested Corridor Consolidation Clusters</div>
              <div className="flex flex-wrap gap-2">
                {candidates.suggestedCorridors.map((g, idx) => (
                  <button
                    key={idx}
                    onClick={() => {
                      setSelectedOrderIds(g.orderIds);
                      setConsolidationEval(null);
                    }}
                    className="px-3 py-1.5 rounded-xl bg-white dark:bg-[#0B1E15] border border-emerald-300 text-xs font-bold cursor-pointer hover:bg-emerald-100"
                  >
                    {g.originCity} &rarr; {g.destinationCity} ({g.orderCount} orders · {g.totalWeightKg} kg)
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="bg-white dark:bg-[#0B1E15] border border-[#DEECE2] dark:border-[#1A3F2E] rounded-2xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-bold text-sm">Select Eligible Paid Inter-City Orders for Shared Corridor Truckload</h2>
                <p className="text-xs text-[#4C725E]">Selected: {selectedOrderIds.length} order(s)</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={allocationStrategy}
                  onChange={(e) => setAllocationStrategy(e.target.value as any)}
                  className="px-3 py-2 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] bg-[#FAF8F5] dark:bg-[#07130D] text-xs font-bold"
                >
                  <option value="WEIGHT_PROPORTIONAL">Weight Proportional</option>
                  <option value="VOLUME_PROPORTIONAL">Volume Proportional</option>
                  <option value="HYBRID">Hybrid Weight + Volume</option>
                </select>
                <button
                  onClick={handleEvaluateConsolidation}
                  disabled={busy === 'eval-consol' || selectedOrderIds.length < 2}
                  className="px-4 py-2 rounded-xl bg-indigo-600 disabled:opacity-45 text-white text-xs font-bold cursor-pointer"
                >
                  Preview Shared Allocation
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#FAF8F5] dark:bg-[#07130D] text-[10px] uppercase font-bold text-[#4C725E]">
                  <tr>
                    <th className="p-3">Pick</th>
                    <th className="p-3">Order</th>
                    <th className="p-3">Corridor</th>
                    <th className="p-3">Weight / Vol</th>
                    <th className="p-3">Handling</th>
                    <th className="p-3">Quoted Freight</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DEECE2] dark:divide-[#1A3F2E]">
                  {candidates.orders.length === 0 ? (
                    <tr><td colSpan={6} className="p-8 text-center text-[#4C725E]">No unassigned confirmed inter-city orders waiting for consolidation.</td></tr>
                  ) : (
                    candidates.orders.map((ord) => {
                      const checked = selectedOrderIds.includes(ord.id);
                      return (
                        <tr key={ord.id} className={checked ? 'bg-emerald-50/60 dark:bg-emerald-950/20' : ''}>
                          <td className="p-3">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setSelectedOrderIds((prev) =>
                                  checked ? prev.filter((x) => x !== ord.id) : [...prev, ord.id]
                                )
                              }
                            />
                          </td>
                          <td className="p-3 font-mono font-bold">#{ord.id.slice(-6).toUpperCase()}<div className="text-[10px] font-sans text-[#4C725E]">{ord.buyerName}</div></td>
                          <td className="p-3">{ord.originCity} &rarr; {ord.destinationCity}</td>
                          <td className="p-3 font-bold">{ord.weightKg} kg · {ord.volumeM3} m³</td>
                          <td className="p-3">{ord.requiresColdChain ? 'Cold-Chain Reefer' : 'Dry / Crate'}</td>
                          <td className="p-3 font-bold">ETB {ord.transportFee.toLocaleString()}</td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {consolidationEval && consolidationEval.isEligible && (
              <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-black text-sm text-emerald-900 dark:text-emerald-200">
                      Combined Vehicle Tier: {VEHICLE_CATEGORY_LABELS[consolidationEval.requiredVehicleCategory] || consolidationEval.requiredVehicleCategory}
                    </div>
                    <div>
                      Separate Orders Cost: <strong>ETB {consolidationEval.separateShipmentsTotalCost}</strong> &rarr; Shared Truck Cost:{' '}
                      <strong className="text-emerald-700 dark:text-emerald-300">ETB {consolidationEval.consolidatedTotalCost}</strong> (Savings:{' '}
                      <strong>ETB {consolidationEval.estimatedSavings}</strong>)
                    </div>
                  </div>
                  <button
                    onClick={handleCreateConsolidatedShipment}
                    disabled={busy === 'exec-consol'}
                    className="px-4 py-2 rounded-xl bg-[#075C3B] text-white font-bold cursor-pointer"
                  >
                    Dispatch Consolidated Truckload
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {consolidationEval.allocation?.allocations?.map((a: any) => (
                    <div key={a.orderId} className="p-2.5 rounded-xl bg-white dark:bg-[#0B1E15] border border-emerald-200 dark:border-emerald-800">
                      <div className="font-mono font-bold">#{a.orderId.slice(-6).toUpperCase()} ({a.allocationPercentage}%)</div>
                      <div>Weight: {a.weightKg} kg · Allocated: <strong>ETB {a.allocatedCost}</strong></div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 5. TRANSPORT PROVIDERS VERIFICATION */}
      {activeTab === 'providers' && (
        <div className="space-y-4">
          <div className="flex gap-2">
            {['ALL', 'PENDING', 'VERIFIED', 'REJECTED', 'SUSPENDED'].map((st) => (
              <button
                key={st}
                onClick={() => setProviderFilter(st)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                  providerFilter === st ? 'bg-[#075C3B] text-white' : 'bg-white dark:bg-[#0B1E15] border border-[#DEECE2] dark:border-[#1A3F2E]'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {providers.map((p) => (
              <div key={p.id} className="bg-white dark:bg-[#0B1E15] border border-[#DEECE2] dark:border-[#1A3F2E] rounded-2xl p-5 space-y-3 text-xs">
                <div className="flex justify-between items-start">
                  <div>
                    <div className="font-black text-sm">{p.companyName}</div>
                    <div className="text-[#4C725E]">{p.contactPhone} · {p.user?.email || p.contactEmail}</div>
                  </div>
                  <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black ${
                    p.verificationStatus === 'VERIFIED' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                  }`}>
                    {p.verificationStatus}
                  </span>
                </div>
                <div className="text-[#4C725E] dark:text-[#90B8A3] space-y-1">
                  <div>License: <strong>{p.businessLicenseNo || 'N/A'}</strong> · TIN: <strong>{p.tinNumber || 'N/A'}</strong></div>
                  <div>Cities: {(p.operatingCities || []).join(', ')}</div>
                  <div>Fleet: {p.vehicles?.length || 0} trucks · {p.drivers?.length || 0} drivers</div>
                </div>
                <div className="flex flex-wrap gap-2 pt-2 border-t border-[#DEECE2] dark:border-[#1A3F2E]">
                  {p.verificationStatus !== 'VERIFIED' && (
                    <button onClick={() => handleVerifyProvider(p.id, 'VERIFIED')} disabled={busy === p.id} className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white font-bold cursor-pointer">
                      Verify Carrier
                    </button>
                  )}
                  {p.verificationStatus !== 'REJECTED' && (
                    <button onClick={() => handleVerifyProvider(p.id, 'REJECTED')} disabled={busy === p.id} className="px-3 py-1.5 rounded-xl border border-rose-300 text-rose-600 font-bold cursor-pointer">
                      Reject
                    </button>
                  )}
                  {p.verificationStatus === 'VERIFIED' && (
                    <button onClick={() => handleVerifyProvider(p.id, 'SUSPENDED')} disabled={busy === p.id} className="px-3 py-1.5 rounded-xl border border-amber-300 text-amber-700 font-bold cursor-pointer">
                      Suspend
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 6. COMMERCIAL VEHICLES COMPLIANCE */}
      {activeTab === 'vehicles' && (
        <div className="bg-white dark:bg-[#0B1E15] border border-[#DEECE2] dark:border-[#1A3F2E] rounded-2xl overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#FAF8F5] dark:bg-[#07130D] text-[10px] uppercase font-bold text-[#4C725E]">
              <tr>
                <th className="p-4">Plate Number</th>
                <th className="p-4">Company</th>
                <th className="p-4">Category &amp; Spec</th>
                <th className="p-4">Status</th>
                <th className="p-4 text-right">Safety Decision</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DEECE2] dark:divide-[#1A3F2E]">
              {vehicles.map((v) => (
                <tr key={v.id}>
                  <td className="p-4 font-mono font-black">{v.plateNumber}</td>
                  <td className="p-4">{v.provider?.companyName}</td>
                  <td className="p-4">
                    <div>{VEHICLE_CATEGORY_LABELS[v.category] || v.category}</div>
                    <div className="text-[11px] text-[#4C725E]">{v.payloadCapacityKg} kg · {v.usableCargoVolumeM3} m³ {v.hasRefrigeration ? '· Refrigerated' : ''}</div>
                  </td>
                  <td className="p-4"><span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">{v.verificationStatus}</span></td>
                  <td className="p-4 text-right space-x-2">
                    {v.verificationStatus !== 'VERIFIED' && (
                      <button onClick={() => handleVerifyVehicle(v.id, 'VERIFIED')} disabled={busy === v.id} className="px-3 py-1 rounded-lg bg-emerald-600 text-white font-bold cursor-pointer">Verify</button>
                    )}
                    {v.verificationStatus !== 'REJECTED' && (
                      <button onClick={() => handleVerifyVehicle(v.id, 'REJECTED')} disabled={busy === v.id} className="px-3 py-1 rounded-lg bg-rose-600 text-white font-bold cursor-pointer">Reject</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* 7. FIXED-PRICE TRANSPORT RATE MATRIX */}
      {activeTab === 'rates' && (
        <div className="space-y-4">
          <div className="flex justify-between items-center">
            <div>
              <h2 className="font-bold text-sm">Admin-Governed V1 Fixed-Price Tariff Matrix</h2>
              <p className="text-xs text-[#4C725E]">Non-overlapping rules stored with immutable version snapshots (`TransportRateVersion`). Existing orders keep their locked `QuotationSnapshot`.</p>
            </div>
            <button onClick={openCreateRateModal} className="px-4 py-2 rounded-xl bg-[#075C3B] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer">
              <Plus className="w-4 h-4" /> Add Fixed Rate Rule
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {rates.map((r) => (
              <div key={r.id} className={`bg-white dark:bg-[#0B1E15] border rounded-2xl p-5 space-y-2.5 text-xs ${r.isActive ? 'border-[#DEECE2] dark:border-[#1A3F2E]' : 'opacity-60 border-dashed border-gray-300'}`}>
                <div className="flex justify-between items-start">
                  <div>
                    <div className="font-bold text-sm">{r.name}</div>
                    <div className="text-[#4C725E]">
                      {VEHICLE_CATEGORY_LABELS[r.vehicleCategory] || r.vehicleCategory} · Corridor:{' '}
                      <strong>{r.originCityName || r.destinationCityName ? `${r.originCityName || '*'} -> ${r.destinationCityName || '*'}` : 'National Default'}</strong>
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 text-[10px] font-black">
                    v{r.version} · {r.isActive ? 'ACTIVE' : 'INACTIVE'}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 bg-[#FAF8F5] dark:bg-[#07130D] p-3 rounded-xl">
                  <div><span className="text-[10px] text-[#4C725E] block">Base Pickup</span><strong>ETB {Number(r.basePickupFee)}</strong></div>
                  <div><span className="text-[10px] text-[#4C725E] block">Per km</span><strong>ETB {Number(r.ratePerKm)}</strong></div>
                  <div><span className="text-[10px] text-[#4C725E] block">Per kg / m³</span><strong>ETB {Number(r.ratePerKg)} / {Number(r.ratePerM3)}</strong></div>
                  <div><span className="text-[10px] text-[#4C725E] block">Extra Stop</span><strong>ETB {Number(r.additionalPickupFee)}</strong></div>
                  <div><span className="text-[10px] text-[#4C725E] block">Loading Fee</span><strong>ETB {Number(r.loadingUnloadingFee)}</strong></div>
                  <div><span className="text-[10px] text-[#4C725E] block">Distance Band</span><strong>{r.minDistanceKm}–{r.maxDistanceKm ?? '∞'} km</strong></div>
                </div>

                <div className="flex justify-between items-center pt-1">
                  <span className="text-[10px] text-[#4C725E] flex items-center gap-1">
                    <History className="w-3 h-3" /> {r.versions?.length || 1} revision(s) archived
                  </span>
                  <div className="space-x-2">
                    <button onClick={() => openEditRateModal(r)} className="px-3 py-1 rounded-lg border border-[#DEECE2] dark:border-[#1A3F2E] font-bold cursor-pointer">Edit Rate</button>
                    <button onClick={() => handleToggleRateActive(r)} disabled={busy === r.id} className="px-3 py-1 rounded-lg bg-amber-100 text-amber-800 font-bold cursor-pointer">
                      {r.isActive ? 'Deactivate' : 'Activate'}
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 8. DISPUTES, INCIDENTS & SETTLEMENTS */}
      {activeTab === 'disputes' && (
        <div className="space-y-6">
          {/* Buyer Shortage Disputes */}
          <div className="bg-white dark:bg-[#0B1E15] border border-[#DEECE2] dark:border-[#1A3F2E] rounded-2xl p-5 space-y-3">
            <h2 className="font-bold text-sm">Inter-City Weight Shortage &amp; Cargo Disputes ({disputeData.disputes?.length || 0})</h2>
            {disputeData.disputes?.length === 0 ? (
              <p className="text-xs text-[#4C725E]">No inter-city buyer disputes reported.</p>
            ) : (
              disputeData.disputes.map((d) => (
                <div key={d.id} className="p-3.5 rounded-xl bg-[#FAF8F5] dark:bg-[#07130D] border border-[#DEECE2] dark:border-[#1A3F2E] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div>
                    <div className="font-bold">Order #{d.orderId.slice(-6).toUpperCase()} — {d.reason}</div>
                    <div className="text-[#4C725E]">Raised by {d.raisedBy?.fullName} · Status: <strong>{d.status}</strong></div>
                  </div>
                  {d.status === 'OPEN' && (
                    <button
                      onClick={() => {
                        setDisputeModal(d);
                        setDisputeResolution({ decision: 'PARTIAL_REFUND', refundAmount: 0, resolutionNotes: '' });
                      }}
                      className="px-3.5 py-1.5 rounded-xl bg-indigo-600 text-white font-bold cursor-pointer"
                    >
                      Resolve Dispute &amp; Settlement
                    </button>
                  )}
                </div>
              ))
            )}
          </div>

          {/* Roadside Incidents */}
          <div className="bg-white dark:bg-[#0B1E15] border border-[#DEECE2] dark:border-[#1A3F2E] rounded-2xl p-5 space-y-3">
            <h2 className="font-bold text-sm">Transit &amp; Roadside Incidents ({disputeData.incidents?.length || 0})</h2>
            {disputeData.incidents?.length === 0 ? (
              <p className="text-xs text-[#4C725E]">No operational transit incidents reported.</p>
            ) : (
              disputeData.incidents.map((inc) => (
                <div key={inc.id} className="p-3.5 rounded-xl bg-[#FAF8F5] dark:bg-[#07130D] border border-[#DEECE2] dark:border-[#1A3F2E] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div>
                    <div className="font-bold">#{inc.shipment?.trackingNumber} · [{inc.severity}] {inc.title}</div>
                    <div className="text-[#4C725E]">{inc.description} · By {inc.reportedBy?.fullName} ({inc.status})</div>
                  </div>
                  {inc.status !== 'RESOLVED' && (
                    <button onClick={() => handleResolveIncident(inc.id)} className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white font-bold cursor-pointer">
                      Mark Resolved
                    </button>
                  )}
                </div>
              ))
            )}
          </div>

          {/* Transport Settlements Ledger */}
          <div className="bg-white dark:bg-[#0B1E15] border border-[#DEECE2] dark:border-[#1A3F2E] rounded-2xl p-5 space-y-3 overflow-x-auto">
            <h2 className="font-bold text-sm">Separated Produce vs Carrier Payout Settlements</h2>
            <table className="w-full text-left text-xs">
              <thead className="text-[10px] uppercase font-bold text-[#4C725E]">
                <tr>
                  <th className="p-2.5">Shipment</th>
                  <th className="p-2.5">Carrier</th>
                  <th className="p-2.5">Produce Net</th>
                  <th className="p-2.5">Carrier Net</th>
                  <th className="p-2.5">Platform Comm.</th>
                  <th className="p-2.5">Status</th>
                  <th className="p-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DEECE2] dark:divide-[#1A3F2E]">
                {disputeData.settlements?.map((s) => (
                  <tr key={s.id}>
                    <td className="p-2.5 font-mono font-bold">#{s.shipment?.trackingNumber}</td>
                    <td className="p-2.5">{s.provider?.companyName || 'Unassigned'}</td>
                    <td className="p-2.5">ETB {Number(s.netFarmerPayout).toLocaleString()}</td>
                    <td className="p-2.5">ETB {Number(s.netCarrierPayout).toLocaleString()}</td>
                    <td className="p-2.5">ETB {Number(s.platformCommission).toLocaleString()}</td>
                    <td className="p-2.5 font-bold">{s.status}</td>
                    <td className="p-2.5 text-right">
                      {s.status === 'ELIGIBLE_FOR_PAYOUT' && (
                        <button onClick={() => handleSettlePayout(s.id)} disabled={busy === s.id} className="px-3 py-1 rounded-lg bg-[#075C3B] text-white font-bold cursor-pointer">
                          Mark Settled
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 9. REPORTS */}
      {activeTab === 'reports' && reportData && (
        <div className="space-y-4">
          <div className="flex justify-between items-center">
            <h2 className="font-bold text-sm">Inter-City Freight Performance &amp; Revenue Report</h2>
            <button onClick={exportReportsCsv} className="px-4 py-2 rounded-xl bg-[#075C3B] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer">
              <Download className="w-4 h-4" /> Export CSV
            </button>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            {[
              { label: 'Total Shipments', val: reportData.totalShipments },
              { label: 'Total Freight Tonnage', val: `${reportData.totalTonnageTons} t` },
              { label: 'Produce Trade GMV', val: `ETB ${Number(reportData.totalProduceGmvETB).toLocaleString()}` },
              { label: 'Freight Turnover', val: `ETB ${Number(reportData.totalFreightVolumeETB).toLocaleString()}` },
              { label: 'Consolidated Buyer Savings', val: `ETB ${Number(reportData.consolidatedSavingsETB).toLocaleString()}` },
            ].map((m, i) => (
              <div key={i} className="bg-white dark:bg-[#0B1E15] border border-[#DEECE2] dark:border-[#1A3F2E] rounded-2xl p-4">
                <div className="text-[11px] font-bold text-[#4C725E]">{m.label}</div>
                <div className="text-lg font-black mt-1">{m.val}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* MODAL: CREATE / EDIT FIXED TRANSPORT RATE */}
      {isRateModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white dark:bg-[#0B1E15] rounded-2xl max-w-lg w-full p-6 space-y-4 border border-[#DEECE2] dark:border-[#1A3F2E]">
            <div className="flex justify-between items-center">
              <h3 className="font-bold text-sm">{editingRateId ? 'Edit Fixed Transport Rate Rule' : 'Add Fixed Transport Rate Rule'}</h3>
              <button onClick={() => setIsRateModalOpen(false)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleSaveRate} className="space-y-3 text-xs">
              <input required placeholder="Policy Rule Name (e.g. Addis -> Hawassa Isuzu 5T)" value={rateForm.name} onChange={(e) => setRateForm({ ...rateForm, name: e.target.value })} className="w-full p-2.5 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] bg-[#FAF8F5] dark:bg-[#07130D]" />
              <select value={rateForm.vehicleCategory} onChange={(e) => setRateForm({ ...rateForm, vehicleCategory: e.target.value })} className="w-full p-2.5 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] bg-[#FAF8F5] dark:bg-[#07130D]">
                {VEHICLE_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <input placeholder="Origin City (Blank = National)" value={rateForm.originCityName} onChange={(e) => setRateForm({ ...rateForm, originCityName: e.target.value })} className="w-full p-2.5 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] bg-[#FAF8F5] dark:bg-[#07130D]" />
                <input placeholder="Dest City (Blank = National)" value={rateForm.destinationCityName} onChange={(e) => setRateForm({ ...rateForm, destinationCityName: e.target.value })} className="w-full p-2.5 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] bg-[#FAF8F5] dark:bg-[#07130D]" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div><label className="font-bold block mb-1">Min Dist (km)</label><input type="number" value={rateForm.minDistanceKm} onChange={(e) => setRateForm({ ...rateForm, minDistanceKm: Number(e.target.value) })} className="w-full p-2 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] bg-[#FAF8F5] dark:bg-[#07130D]" /></div>
                <div><label className="font-bold block mb-1">Max Dist (km)</label><input type="number" placeholder="∞" value={rateForm.maxDistanceKm} onChange={(e) => setRateForm({ ...rateForm, maxDistanceKm: e.target.value })} className="w-full p-2 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] bg-[#FAF8F5] dark:bg-[#07130D]" /></div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div><label className="font-bold block mb-1">Base Pickup (ETB)</label><input type="number" required value={rateForm.basePickupFee} onChange={(e) => setRateForm({ ...rateForm, basePickupFee: Number(e.target.value) })} className="w-full p-2 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] bg-[#FAF8F5] dark:bg-[#07130D]" /></div>
                <div><label className="font-bold block mb-1">Per km (ETB)</label><input type="number" step="0.5" required value={rateForm.ratePerKm} onChange={(e) => setRateForm({ ...rateForm, ratePerKm: Number(e.target.value) })} className="w-full p-2 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] bg-[#FAF8F5] dark:bg-[#07130D]" /></div>
                <div><label className="font-bold block mb-1">Per kg (ETB)</label><input type="number" step="0.1" value={rateForm.ratePerKg} onChange={(e) => setRateForm({ ...rateForm, ratePerKg: Number(e.target.value) })} className="w-full p-2 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] bg-[#FAF8F5] dark:bg-[#07130D]" /></div>
                <div><label className="font-bold block mb-1">Extra Stop (ETB)</label><input type="number" value={rateForm.additionalPickupFee} onChange={(e) => setRateForm({ ...rateForm, additionalPickupFee: Number(e.target.value) })} className="w-full p-2 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] bg-[#FAF8F5] dark:bg-[#07130D]" /></div>
                <div><label className="font-bold block mb-1">Loading (ETB)</label><input type="number" value={rateForm.loadingUnloadingFee} onChange={(e) => setRateForm({ ...rateForm, loadingUnloadingFee: Number(e.target.value) })} className="w-full p-2 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] bg-[#FAF8F5] dark:bg-[#07130D]" /></div>
                <div><label className="font-bold block mb-1">Cold Mult.</label><input type="number" step="0.05" value={rateForm.coldChainMultiplier} onChange={(e) => setRateForm({ ...rateForm, coldChainMultiplier: Number(e.target.value) })} className="w-full p-2 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] bg-[#FAF8F5] dark:bg-[#07130D]" /></div>
              </div>
              <input placeholder="Audit Change Reason" value={rateForm.changeReason} onChange={(e) => setRateForm({ ...rateForm, changeReason: e.target.value })} className="w-full p-2.5 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] bg-[#FAF8F5] dark:bg-[#07130D]" />
              <button type="submit" disabled={busy === 'save-rate'} className="w-full py-2.5 rounded-xl bg-[#075C3B] text-white font-bold cursor-pointer">
                {editingRateId ? 'Save Versioned Rate Update' : 'Create Fixed Rate Rule'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: ADMIN MANUAL ASSIGN */}
      {assignModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-[#0B1E15] rounded-2xl max-w-md w-full p-6 space-y-4 border border-[#DEECE2] dark:border-[#1A3F2E]">
            <div className="flex justify-between items-center">
              <h3 className="font-bold text-sm">Assign Carrier to #{assignModal.trackingNumber}</h3>
              <button onClick={() => setAssignModal(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleManualAssign} className="space-y-3 text-xs">
              <select required value={assignForm.providerId} onChange={(e) => setAssignForm({ providerId: e.target.value, vehicleId: '', driverId: '' })} className="w-full p-2.5 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] bg-[#FAF8F5] dark:bg-[#07130D]">
                <option value="">Select verified transport company...</option>
                {verifiedProvidersList.map((p) => <option key={p.id} value={p.id}>{p.companyName}</option>)}
              </select>
              <select required value={assignForm.vehicleId} onChange={(e) => setAssignForm({ ...assignForm, vehicleId: e.target.value })} className="w-full p-2.5 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] bg-[#FAF8F5] dark:bg-[#07130D]">
                <option value="">Select verified vehicle...</option>
                {(selectedAssignProvider?.vehicles || [])
                  .filter((v: any) => v.verificationStatus === 'VERIFIED')
                  .map((v: any) => (
                    <option key={v.id} value={v.id}>
                      {v.plateNumber} ({v.payloadCapacityKg} kg)
                    </option>
                  ))}
              </select>
              <select value={assignForm.driverId} onChange={(e) => setAssignForm({ ...assignForm, driverId: e.target.value })} className="w-full p-2.5 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] bg-[#FAF8F5] dark:bg-[#07130D]">
                <option value="">Select driver (optional)...</option>
                {(selectedAssignProvider?.drivers || []).map((d: any) => (
                  <option key={d.id} value={d.id}>{d.fullName}</option>
                ))}
              </select>
              <button type="submit" disabled={busy === assignModal.id} className="w-full py-2.5 rounded-xl bg-indigo-600 text-white font-bold cursor-pointer">Confirm Manual Dispatch Assignment</button>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: RESCHEDULE SHIPMENT */}
      {rescheduleModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-[#0B1E15] rounded-2xl max-w-md w-full p-6 space-y-4 border border-[#DEECE2] dark:border-[#1A3F2E]">
            <div className="flex justify-between items-center">
              <h3 className="font-bold text-sm">Reschedule #{rescheduleModal.trackingNumber}</h3>
              <button onClick={() => setRescheduleModal(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleReschedule} className="space-y-3 text-xs">
              <div><label className="font-bold block mb-1">Scheduled Pickup Date/Time</label><input type="datetime-local" value={rescheduleForm.scheduledPickupDate} onChange={(e) => setRescheduleForm({ ...rescheduleForm, scheduledPickupDate: e.target.value })} className="w-full p-2.5 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] bg-[#FAF8F5] dark:bg-[#07130D]" /></div>
              <div><label className="font-bold block mb-1">Estimated Arrival</label><input type="datetime-local" value={rescheduleForm.estimatedArrivalDate} onChange={(e) => setRescheduleForm({ ...rescheduleForm, estimatedArrivalDate: e.target.value })} className="w-full p-2.5 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] bg-[#FAF8F5] dark:bg-[#07130D]" /></div>
              <input placeholder="Reschedule Reason" value={rescheduleForm.reason} onChange={(e) => setRescheduleForm({ ...rescheduleForm, reason: e.target.value })} className="w-full p-2.5 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] bg-[#FAF8F5] dark:bg-[#07130D]" />
              <button type="submit" disabled={busy === rescheduleModal.id} className="w-full py-2.5 rounded-xl bg-[#075C3B] text-white font-bold cursor-pointer">Save Updated Schedule</button>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: RESOLVE DISPUTE & SETTLEMENT */}
      {disputeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-[#0B1E15] rounded-2xl max-w-md w-full p-6 space-y-4 border border-[#DEECE2] dark:border-[#1A3F2E]">
            <div className="flex justify-between items-center">
              <h3 className="font-bold text-sm">Resolve Dispute &amp; Financial Hold</h3>
              <button onClick={() => setDisputeModal(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleResolveDispute} className="space-y-3 text-xs">
              <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200">{disputeModal.reason}</div>
              <select value={disputeResolution.decision} onChange={(e) => setDisputeResolution({ ...disputeResolution, decision: e.target.value as any })} className="w-full p-2.5 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] bg-[#FAF8F5] dark:bg-[#07130D]">
                <option value="PARTIAL_REFUND">Partial Refund / Adjustment</option>
                <option value="RELEASE_PAYOUT">Release Full Payout to Carrier &amp; Farmer</option>
                <option value="FULL_REFUND">Full Refund to Buyer</option>
              </select>
              <input type="number" step="0.01" placeholder="Adjustment / Refund Amount (ETB)" value={disputeResolution.refundAmount} onChange={(e) => setDisputeResolution({ ...disputeResolution, refundAmount: Number(e.target.value) })} className="w-full p-2.5 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] bg-[#FAF8F5] dark:bg-[#07130D]" />
              <textarea required rows={2} placeholder="Administrative resolution notes..." value={disputeResolution.resolutionNotes} onChange={(e) => setDisputeResolution({ ...disputeResolution, resolutionNotes: e.target.value })} className="w-full p-2.5 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] bg-[#FAF8F5] dark:bg-[#07130D]" />
              <button type="submit" disabled={busy === disputeModal.id} className="w-full py-2.5 rounded-xl bg-indigo-600 text-white font-bold cursor-pointer">Apply Resolution</button>
            </form>
          </div>
        </div>
      )}

      <ActionDialogModal
        open={Boolean(promptDialog)}
        mode="prompt"
        danger={promptDialog?.danger}
        title={promptDialog?.title || ''}
        description={promptDialog?.description}
        defaultValue={promptDialog?.defaultValue || ''}
        confirmLabel="Submit"
        loading={Boolean(busy)}
        onConfirm={(val) => (promptDialog ? promptDialog.onSubmit(val) : undefined)}
        onClose={() => setPromptDialog(null)}
      />
    </div>
  );
}
