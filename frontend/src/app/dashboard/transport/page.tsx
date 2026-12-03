'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  Truck,
  Clock,
  CheckCircle2,
  ShieldCheck,
  Loader2,
  Package,
  Plus,
  Scale,
  Snowflake,
  AlertCircle,
  DollarSign,
  X,
  ArrowRight,
  Users,
  AlertTriangle,
  Building2,
  RefreshCw,
  LogOut,
  XCircle,
  Upload,
  FileText,
  UserCheck,
} from 'lucide-react';
import { RouteGuard } from '@/components/auth/RouteGuard';
import { useAuth } from '@/context/AuthContext';
import { ThemeToggle } from '@/components/layout/ThemeToggle';
import {
  logisticsApi,
  VEHICLE_CATEGORIES,
  VEHICLE_CATEGORY_LABELS,
  ETHIOPIAN_CITIES,
} from '@/lib/logisticsApi';

type TabKey = 'overview' | 'available' | 'active' | 'completed' | 'vehicles' | 'drivers' | 'earnings' | 'profile';

const DRIVER_NEXT_MILESTONES: Record<string, Array<{ status: string; label: string; color: string }>> = {
  SCHEDULED: [{ status: 'PICKUP_IN_PROGRESS', label: 'Depart for Farm Pickup', color: 'bg-blue-600 hover:bg-blue-700' }],
  PICKUP_IN_PROGRESS: [{ status: 'LOADING', label: 'Arrived — Start Loading', color: 'bg-indigo-600 hover:bg-indigo-700' }],
  LOADING: [{ status: 'READY_FOR_DISPATCH', label: 'Seal Cargo & Ready Dispatch', color: 'bg-purple-600 hover:bg-purple-700' }],
  READY_FOR_DISPATCH: [{ status: 'IN_TRANSIT', label: 'Depart Highway Corridor', color: 'bg-emerald-600 hover:bg-emerald-700' }],
  IN_TRANSIT: [{ status: 'ARRIVED', label: 'Arrived at Destination Hub', color: 'bg-teal-600 hover:bg-teal-700' }],
  ARRIVED: [{ status: 'UNLOADING', label: 'Begin Offloading (Await Buyer OTP)', color: 'bg-amber-600 hover:bg-amber-700' }],
};

function TransportPortalContent() {
  const { user, logout } = useAuth();
  const [activeTab, setActiveTab] = useState<TabKey>('overview');
  const [profile, setProfile] = useState<any | null>(null);
  const [vehicles, setVehicles] = useState<any[]>([]);
  const [drivers, setDrivers] = useState<any[]>([]);
  const [availableShipments, setAvailableShipments] = useState<any[]>([]);
  const [providerVerified, setProviderVerified] = useState<boolean>(true);
  const [myShipments, setMyShipments] = useState<any[]>([]);
  const [earnings, setEarnings] = useState<{ summary: any; settlements: any[] }>({ summary: {}, settlements: [] });
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);

  const notify = (msg: string, type: 'success' | 'error' = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 4500);
  };

  // Profile Registration / Edit Form
  const [profileForm, setProfileForm] = useState({
    companyName: '',
    businessLicenseNo: '',
    tinNumber: '',
    contactPhone: '',
    contactEmail: '',
    operatingCities: ['Addis Ababa', 'Hawassa'],
    verificationDocuments: {
      businessLicenseDocUrl: '',
      tinDocUrl: '',
    },
  });

  // Release Load Modal
  const [releaseModal, setReleaseModal] = useState<any | null>(null);
  const [releaseReason, setReleaseReason] = useState('');

  // Reassign Driver Modal
  const [driverModal, setDriverModal] = useState<{ shipment: any; driverId: string } | null>(null);

  // Add Vehicle Modal
  const [isVehicleModalOpen, setIsVehicleModalOpen] = useState(false);
  const [vehicleForm, setVehicleForm] = useState({
    plateNumber: '',
    category: 'MEDIUM_TRUCK_ISUZU_5T',
    payloadCapacityKg: 5000,
    usableCargoVolumeM3: 24,
    hasRefrigeration: false,
    makeModel: '',
    yearOfManufacture: 2022,
    registrationDocUrl: '',
  });

  // Add Driver Modal
  const [isDriverModalOpen, setIsDriverModalOpen] = useState(false);
  const [driverForm, setDriverForm] = useState({
    fullName: '',
    phone: '',
    licenseNumber: '',
    licenseCategory: 'HEAVY_COMMERCIAL_5',
    vehicleId: '',
    licenseDocUrl: '',
  });

  // Accept Shipment Modal
  const [acceptModal, setAcceptModal] = useState<any | null>(null);
  const [selectedVehicleId, setSelectedVehicleId] = useState('');
  const [selectedDriverId, setSelectedDriverId] = useState('');

  // Confirm Pickup Handover Modal
  const [pickupModal, setPickupModal] = useState<any | null>(null);
  const [pickupForm, setPickupForm] = useState({
    collectedQuantityKg: 0,
    packageCount: 1,
    cargoCondition: 'GOOD',
    photoEvidenceUrl: '',
    notes: '',
  });

  // Report Incident Modal
  const [incidentModal, setIncidentModal] = useState<any | null>(null);
  const [incidentForm, setIncidentForm] = useState({
    type: 'DELAY',
    severity: 'MEDIUM',
    title: '',
    description: '',
    estimatedDelayHours: 2,
    photoEvidenceUrl: '',
  });

  const [uploadingMedia, setUploadingMedia] = useState(false);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const [profRes, vehRes, drvRes, availRes, myShipRes, earnRes] = await Promise.all([
        logisticsApi.getProviderProfile().catch(() => null),
        logisticsApi.getVehicles().catch(() => []),
        logisticsApi.getDrivers().catch(() => []),
        logisticsApi.getAvailableShipments().catch(() => ({ data: [], meta: { providerVerified: false } })),
        logisticsApi.getProviderShipments().catch(() => []),
        logisticsApi.getProviderEarnings().catch(() => ({ summary: {}, settlements: [] })),
      ]);

      setProfile(profRes);
      if (profRes) {
        const docs = (profRes.verificationDocuments as Record<string, string> | null) || {};
        setProfileForm({
          companyName: profRes.companyName || '',
          businessLicenseNo: profRes.businessLicenseNo || '',
          tinNumber: profRes.tinNumber || '',
          contactPhone: profRes.contactPhone || '',
          contactEmail: profRes.contactEmail || '',
          operatingCities: profRes.operatingCities?.length ? profRes.operatingCities : ['Addis Ababa'],
          verificationDocuments: {
            businessLicenseDocUrl: docs.businessLicenseDocUrl || '',
            tinDocUrl: docs.tinDocUrl || '',
          },
        });
      } else if (user) {
        setProfileForm((p) => ({ ...p, companyName: `${user.fullName} Transport`, contactPhone: user.phone || '' }));
      }

      const vList = Array.isArray(vehRes) ? vehRes : (vehRes as any)?.data || [];
      setVehicles(vList);

      const dList = Array.isArray(drvRes) ? drvRes : (drvRes as any)?.data || [];
      setDrivers(dList);

      if (availRes && Array.isArray(availRes.data)) {
        setAvailableShipments(availRes.data);
        setProviderVerified(availRes.meta?.providerVerified !== false);
      } else if (Array.isArray(availRes)) {
        setAvailableShipments(availRes);
      }

      const sList = Array.isArray(myShipRes) ? myShipRes : (myShipRes as any)?.data || [];
      setMyShipments(sList);
      if (earnRes && earnRes.summary) setEarnings(earnRes);
    } catch (err: any) {
      notify(err?.message || 'Failed to sync carrier portal.', 'error');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleUploadFile = async (file: File | undefined, onUrl: (url: string) => void, cat: string) => {
    if (!file) return;
    setUploadingMedia(true);
    try {
      const res = await logisticsApi.uploadMedia(file, cat);
      onUrl(res.secureUrl);
      notify('Document / evidence uploaded.');
    } catch (err: any) {
      notify(err?.message || 'File upload failed.', 'error');
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setBusyId('profile');
      const docsPayload: Record<string, string> = {};
      if (profileForm.verificationDocuments.businessLicenseDocUrl) {
        docsPayload.businessLicenseDocUrl = profileForm.verificationDocuments.businessLicenseDocUrl;
      }
      if (profileForm.verificationDocuments.tinDocUrl) {
        docsPayload.tinDocUrl = profileForm.verificationDocuments.tinDocUrl;
      }
      const payload = {
        ...profileForm,
        ...(Object.keys(docsPayload).length > 0 ? { verificationDocuments: docsPayload } : {}),
      };
      if (profile) {
        await logisticsApi.updateProviderProfile(payload);
        notify('Transport provider profile updated.');
      } else {
        await logisticsApi.registerProvider(payload);
        notify('Provider registered and submitted for administrator verification!');
      }
      await loadData();
    } catch (err: any) {
      notify(err?.message || 'Failed to save provider profile.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleAddVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setBusyId('add-vehicle');
      await logisticsApi.addVehicle(vehicleForm);
      notify('Commercial vehicle added! Admin safety verification pending.');
      setIsVehicleModalOpen(false);
      setVehicleForm({
        plateNumber: '',
        category: 'MEDIUM_TRUCK_ISUZU_5T',
        payloadCapacityKg: 5000,
        usableCargoVolumeM3: 24,
        hasRefrigeration: false,
        makeModel: '',
        yearOfManufacture: 2022,
        registrationDocUrl: '',
      });
      await loadData();
    } catch (err: any) {
      notify(err?.message || 'Unable to add vehicle.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleVehicleStatus = async (vehicle: any) => {
    const nextStatus = vehicle.status === 'AVAILABLE' ? 'MAINTENANCE' : 'AVAILABLE';
    try {
      setBusyId(vehicle.id);
      await logisticsApi.updateVehicle(vehicle.id, { status: nextStatus });
      notify(`Vehicle ${vehicle.plateNumber} marked ${nextStatus}.`);
      await loadData();
    } catch (err: any) {
      notify(err?.message || 'Cannot update vehicle status.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleAddDriver = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setBusyId('add-driver');
      await logisticsApi.addDriver({
        ...driverForm,
        vehicleId: driverForm.vehicleId || undefined,
      });
      notify('Commercial driver added to roster.');
      setIsDriverModalOpen(false);
      setDriverForm({
        fullName: '',
        phone: '',
        licenseNumber: '',
        licenseCategory: 'HEAVY_COMMERCIAL_5',
        vehicleId: '',
        licenseDocUrl: '',
      });
      await loadData();
    } catch (err: any) {
      notify(err?.message || 'Unable to register driver.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleDriverActive = async (driver: any) => {
    try {
      setBusyId(driver.id);
      await logisticsApi.updateDriver(driver.id, { isActive: !driver.isActive });
      notify(`Driver ${driver.fullName} is now ${!driver.isActive ? 'Active' : 'Inactive'}.`);
      await loadData();
    } catch (err: any) {
      notify(err?.message || 'Failed to update driver.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const openAcceptModal = (shipment: any) => {
    const compatible = vehicles.filter(
      (v) =>
        v.verificationStatus === 'VERIFIED' &&
        v.status === 'AVAILABLE' &&
        v.payloadCapacityKg >= shipment.totalCargoWeightKg &&
        v.usableCargoVolumeM3 >= shipment.totalCargoVolumeM3 &&
        (!shipment.requiresColdChain || v.hasRefrigeration)
    );
    setAcceptModal(shipment);
    setSelectedVehicleId(compatible[0]?.id || '');
    setSelectedDriverId(drivers.find((d) => d.isActive)?.id || '');
  };

  const handleAcceptShipment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!acceptModal || !selectedVehicleId) {
      notify('Select a verified compatible truck before claiming.', 'error');
      return;
    }
    try {
      setBusyId(acceptModal.id);
      await logisticsApi.acceptShipment(acceptModal.id, selectedVehicleId, selectedDriverId || undefined);
      notify(`Claimed shipment #${acceptModal.trackingNumber}! Check Active Runs tab.`);
      setAcceptModal(null);
      setActiveTab('active');
      await loadData();
    } catch (err: any) {
      notify(err?.message || 'Failed to accept shipment.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmReleaseShipment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!releaseModal || !releaseReason.trim()) {
      notify('Please provide a reason for releasing this assignment.', 'error');
      return;
    }
    try {
      setBusyId(releaseModal.id);
      await logisticsApi.rejectShipment(releaseModal.id, releaseReason.trim());
      notify('Assignment released back to dispatch board.');
      setReleaseModal(null);
      setReleaseReason('');
      await loadData();
    } catch (err: any) {
      notify(err?.message || 'Cannot release shipment.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleReassignDriver = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!driverModal || !driverModal.driverId) {
      notify('Select an active driver to assign.', 'error');
      return;
    }
    try {
      setBusyId(driverModal.shipment.id);
      await logisticsApi.reassignDriver(driverModal.shipment.id, driverModal.driverId);
      notify(`Driver updated for #${driverModal.shipment.trackingNumber}.`);
      setDriverModal(null);
      await loadData();
    } catch (err: any) {
      notify(err?.message || 'Failed to reassign driver.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleAdvanceMilestone = async (shipmentId: string, status: string, label: string) => {
    try {
      setBusyId(shipmentId);
      await logisticsApi.updateMilestone(shipmentId, { status, title: label });
      notify(`Shipment updated: ${label}`);
      await loadData();
    } catch (err: any) {
      notify(err?.message || 'Cannot advance shipment status.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmPickup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pickupModal) return;
    try {
      setBusyId(pickupModal.id);
      await logisticsApi.confirmPickup(pickupModal.shipmentId, pickupModal.id, {
        collectedQuantityKg: Number(pickupForm.collectedQuantityKg),
        packageCount: Number(pickupForm.packageCount),
        cargoCondition: pickupForm.cargoCondition,
        photoEvidenceUrl: pickupForm.photoEvidenceUrl || undefined,
        notes: pickupForm.notes,
        farmerConfirmed: false,
      });
      notify('Farm gate loading confirmed!');
      setPickupModal(null);
      await loadData();
    } catch (err: any) {
      notify(err?.message || 'Pickup confirmation failed.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleReportIncident = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!incidentModal) return;
    try {
      setBusyId(incidentModal.id);
      await logisticsApi.reportIncident(incidentModal.id, incidentForm);
      notify('Operational incident logged and buyers/ops alerted.');
      setIncidentModal(null);
      await loadData();
    } catch (err: any) {
      notify(err?.message || 'Failed to submit incident.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const activeRuns = myShipments.filter((s) =>
    ['SCHEDULED', 'PICKUP_IN_PROGRESS', 'LOADING', 'READY_FOR_DISPATCH', 'IN_TRANSIT', 'ARRIVED', 'UNLOADING'].includes(s.status)
  );
  const completedRuns = myShipments.filter((s) =>
    ['DELIVERED', 'PARTIALLY_DELIVERED', 'FAILED', 'CANCELLED'].includes(s.status)
  );

  return (
    <div className="min-h-screen bg-[#FAF8F5] dark:bg-[#07130D] text-[#1D2B22] dark:text-[#E6F4ED] flex flex-col font-sans">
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

      {/* Top Navigation */}
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-[#0B1E15]/95 backdrop-blur-md border-b border-[#DEECE2] dark:border-[#1A3F2E] px-4 sm:px-6 h-16 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link href="/" className="w-9 h-9 rounded-xl bg-[#075C3B] text-white flex items-center justify-center shadow-sm">
            <Truck className="w-5 h-5" />
          </Link>
          <div>
            <div className="font-black text-sm sm:text-base tracking-tight">AgriMarket Commercial Freight Portal</div>
            <div className="text-[11px] text-[#4C725E] dark:text-[#90B8A3]">
              {profile?.companyName || user?.fullName} · V1 Fixed-Price Inter-City Logistics
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={loadData}
            className="p-2 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] hover:bg-emerald-50 dark:hover:bg-white/5 cursor-pointer"
            title="Refresh"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <ThemeToggle />
          <button
            onClick={logout}
            className="px-3 py-1.5 rounded-xl text-xs font-bold border border-[#DEECE2] dark:border-[#1A3F2E] hover:bg-rose-50 hover:text-rose-700 flex items-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Sign Out</span>
          </button>
        </div>
      </header>

      <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6 flex-1">
        {/* Verification Banner */}
        {!loading && (!profile || profile.verificationStatus !== 'VERIFIED') && (
          <div className="p-4 rounded-2xl border bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3 text-xs">
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <div className="font-black text-sm">
                  {!profile
                    ? 'Complete Your Commercial Transport Profile'
                    : `Carrier Verification Status: ${profile.verificationStatus}`}
                </div>
                <p className="opacity-90 mt-0.5">
                  {profile?.verificationNote ||
                    'Submit your commercial transport license and vehicle fleet details so administrators can approve your account to claim shipments.'}
                </p>
              </div>
            </div>
            <button
              onClick={() => setActiveTab('profile')}
              className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs shrink-0 cursor-pointer"
            >
              {profile ? 'View Company Profile' : 'Register Company'}
            </button>
          </div>
        )}

        {/* Navigation Tabs */}
        <div className="flex overflow-x-auto gap-1.5 pb-1">
          {[
            { id: 'overview', label: 'Overview' },
            { id: 'available', label: `Open Loads (${availableShipments.length})` },
            { id: 'active', label: `Active Runs (${activeRuns.length})` },
            { id: 'completed', label: `Completed (${completedRuns.length})` },
            { id: 'vehicles', label: `Vehicles (${vehicles.length})` },
            { id: 'drivers', label: `Drivers (${drivers.length})` },
            { id: 'earnings', label: 'Earnings' },
            { id: 'profile', label: 'Company & Docs' },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as TabKey)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                activeTab === tab.id
                  ? 'bg-[#075C3B] text-white shadow-sm'
                  : 'bg-white dark:bg-[#0B1E15] border border-[#DEECE2] dark:border-[#1A3F2E] text-[#4C725E] dark:text-[#90B8A3] hover:border-emerald-500'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* TAB 1: OVERVIEW */}
        {activeTab === 'overview' && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                { label: 'Available Open Loads', val: availableShipments.length, icon: Package, color: 'text-indigo-600' },
                { label: 'Active Assigned Runs', val: activeRuns.length, icon: Truck, color: 'text-emerald-600' },
                { label: 'Verified Fleet Trucks', val: vehicles.filter((v) => v.verificationStatus === 'VERIFIED').length, icon: ShieldCheck, color: 'text-teal-600' },
                {
                  label: 'Net Carrier Payouts (ETB)',
                  val: `ETB ${Number((earnings.summary?.eligibleForPayout || 0) + (earnings.summary?.settledPayout || 0)).toLocaleString()}`,
                  icon: DollarSign,
                  color: 'text-amber-600',
                },
              ].map((kpi, idx) => (
                <div key={idx} className="bg-white dark:bg-[#0B1E15] border border-[#DEECE2] dark:border-[#1A3F2E] rounded-2xl p-5 shadow-xs">
                  <div className="flex items-center justify-between text-xs text-[#4C725E] dark:text-[#90B8A3] font-bold">
                    <span>{kpi.label}</span>
                    <kpi.icon className={`w-4 h-4 ${kpi.color}`} />
                  </div>
                  <div className="text-2xl font-black mt-2">{kpi.val}</div>
                </div>
              ))}
            </div>

            <div className="bg-white dark:bg-[#0B1E15] border border-[#DEECE2] dark:border-[#1A3F2E] rounded-2xl p-6 space-y-3">
              <h2 className="font-bold text-sm">Fleet Readiness Checklist</h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="p-3.5 rounded-xl bg-[#FAF8F5] dark:bg-[#07130D] border border-[#DEECE2] dark:border-[#1A3F2E]">
                  <div className="font-bold">1. Carrier Account</div>
                  <div className="mt-1 font-semibold text-emerald-700 dark:text-emerald-400">
                    {profile?.verificationStatus || 'NOT REGISTERED'}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-[#FAF8F5] dark:bg-[#07130D] border border-[#DEECE2] dark:border-[#1A3F2E]">
                  <div className="font-bold">2. Verified Trucks</div>
                  <div className="mt-1 font-semibold">
                    {vehicles.filter((v) => v.verificationStatus === 'VERIFIED').length} of {vehicles.length} verified
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-[#FAF8F5] dark:bg-[#07130D] border border-[#DEECE2] dark:border-[#1A3F2E]">
                  <div className="font-bold">3. Active Drivers</div>
                  <div className="mt-1 font-semibold">{drivers.filter((d) => d.isActive).length} active driver(s)</div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: OPEN SHIPMENTS LOAD BOARD */}
        {activeTab === 'available' && (
          <div className="space-y-4">
            {!providerVerified ? (
              <div className="bg-white dark:bg-[#0B1E15] border border-[#DEECE2] dark:border-[#1A3F2E] rounded-2xl p-10 text-center space-y-2">
                <ShieldCheck className="w-10 h-10 text-amber-500 mx-auto" />
                <h3 className="font-bold text-base">Verification Required to View &amp; Claim Open Freight Loads</h3>
                <p className="text-xs text-[#4C725E] dark:text-[#90B8A3] max-w-md mx-auto">
                  Only administrator-verified transport companies with verified trucks can accept V1 fixed-price commercial shipments.
                </p>
              </div>
            ) : availableShipments.length === 0 ? (
              <div className="bg-white dark:bg-[#0B1E15] border border-[#DEECE2] dark:border-[#1A3F2E] rounded-2xl p-12 text-center text-xs text-[#4C725E]">
                No unassigned shipments available right now. Check back shortly.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {availableShipments.map((s) => (
                  <div key={s.id} className="bg-white dark:bg-[#0B1E15] border border-[#DEECE2] dark:border-[#1A3F2E] rounded-2xl p-5 space-y-3 shadow-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-black text-sm">#{s.trackingNumber}</span>
                          {s.requiresColdChain && (
                            <span className="px-2 py-0.5 rounded-full bg-cyan-100 text-cyan-800 text-[10px] font-bold flex items-center gap-1">
                              <Snowflake className="w-3 h-3" /> Cold-Chain
                            </span>
                          )}
                        </div>
                        <div className="text-xs font-semibold text-[#4C725E] dark:text-[#90B8A3] mt-0.5">
                          {s.originCityName || 'Regional Hub'} &rarr; {s.destinationCityName || 'Destination City'}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-[10px] uppercase font-bold text-[#4C725E]">Fixed Freight Tariff</div>
                        <div className="text-base font-black text-[#075C3B] dark:text-[#34D399]">
                          ETB {Number(s.totalTransportCost).toLocaleString()}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-xs bg-[#FAF8F5] dark:bg-[#07130D] p-3 rounded-xl">
                      <div>
                        <div className="text-[10px] text-[#4C725E]">Payload</div>
                        <div className="font-bold">{s.totalCargoWeightKg} kg</div>
                      </div>
                      <div>
                        <div className="text-[10px] text-[#4C725E]">Volume</div>
                        <div className="font-bold">{Number(s.totalCargoVolumeM3 || 0).toFixed(2)} m³</div>
                      </div>
                      <div>
                        <div className="text-[10px] text-[#4C725E]">Required Tier</div>
                        <div className="font-bold truncate">{VEHICLE_CATEGORY_LABELS[s.requiredCategory] || s.requiredCategory}</div>
                      </div>
                    </div>

                    {s.pickups?.length > 0 && (
                      <div className="text-xs space-y-1">
                        <div className="font-bold text-[11px]">Farm Gate Stops ({s.pickups.length}):</div>
                        {s.pickups.map((p: any) => (
                          <div key={p.id} className="text-[11px] text-[#4C725E] dark:text-[#90B8A3] flex justify-between">
                            <span>Stop #{p.pickupSequence}: {p.pickupAddress}</span>
                            <span className="font-mono font-bold">{p.collectedQuantityKg} kg</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {s.fleetCompatibilityHint && (
                      <div className="text-[11px] text-amber-700 dark:text-amber-300 font-semibold flex items-center gap-1.5">
                        <AlertCircle className="w-3.5 h-3.5" />
                        <span>{s.fleetCompatibilityHint}</span>
                      </div>
                    )}

                    <button
                      onClick={() => openAcceptModal(s)}
                      disabled={!s.isCompatibleWithFleet}
                      className="w-full py-2.5 rounded-xl bg-[#075C3B] hover:bg-[#05462D] disabled:opacity-45 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <span>{s.isCompatibleWithFleet ? 'Accept & Assign Verified Truck' : 'No Compatible Verified Truck Available'}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: ACTIVE & ASSIGNED RUNS */}
        {activeTab === 'active' && (
          <div className="space-y-4">
            {activeRuns.length === 0 ? (
              <div className="bg-white dark:bg-[#0B1E15] border border-[#DEECE2] dark:border-[#1A3F2E] rounded-2xl p-12 text-center text-xs text-[#4C725E]">
                No active runs currently assigned. Accept an open load to start dispatching.
              </div>
            ) : (
              activeRuns.map((s) => {
                const nextSteps = DRIVER_NEXT_MILESTONES[s.status] || [];
                return (
                  <div key={s.id} className="bg-white dark:bg-[#0B1E15] border border-[#DEECE2] dark:border-[#1A3F2E] rounded-2xl p-5 space-y-4 shadow-xs">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#DEECE2] dark:border-[#1A3F2E] pb-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-black text-sm">#{s.trackingNumber}</span>
                          <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 text-[10px] font-black">
                            {s.status.replace(/_/g, ' ')}
                          </span>
                        </div>
                        <div className="text-xs text-[#4C725E] dark:text-[#90B8A3] mt-0.5">
                          {s.originCityName || 'Origin'} &rarr; {s.destinationCityName || 'Destination'} · Truck: {s.vehicle?.plateNumber} · Driver: {s.driver?.fullName || 'Fleet Driver'}
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {nextSteps.map((step) => (
                          <button
                            key={step.status}
                            disabled={busyId === s.id}
                            onClick={() => handleAdvanceMilestone(s.id, step.status, step.label)}
                            className={`px-3.5 py-2 rounded-xl text-white text-xs font-bold cursor-pointer ${step.color}`}
                          >
                            {step.label}
                          </button>
                        ))}
                        <button
                          onClick={() => {
                            setIncidentModal(s);
                            setIncidentForm({ type: 'DELAY', severity: 'MEDIUM', title: '', description: '', estimatedDelayHours: 2, photoEvidenceUrl: '' });
                          }}
                          className="px-3 py-2 rounded-xl border border-amber-300 text-amber-700 dark:text-amber-300 text-xs font-bold cursor-pointer"
                        >
                          Report Incident
                        </button>
                        <button
                          onClick={() =>
                            setDriverModal({
                              shipment: s,
                              driverId: s.assignedDriverId || s.driver?.id || drivers.find((d) => d.isActive)?.id || '',
                            })
                          }
                          className="px-3 py-2 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] text-xs font-bold flex items-center gap-1.5 cursor-pointer hover:bg-emerald-50 dark:hover:bg-white/5"
                        >
                          <UserCheck className="w-3.5 h-3.5 text-[#075C3B] dark:text-[#34D399]" />
                          Reassign Driver
                        </button>
                        {['SCHEDULED', 'PICKUP_IN_PROGRESS'].includes(s.status) && (
                          <button
                            onClick={() => {
                              setReleaseModal(s);
                              setReleaseReason('');
                            }}
                            className="px-3 py-2 rounded-xl border border-rose-300 text-rose-600 text-xs font-bold cursor-pointer"
                          >
                            Release Load
                          </button>
                        )}
                      </div>
                    </div>

                    {s.status === 'UNLOADING' && (
                      <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs font-semibold text-amber-800 dark:text-amber-200">
                        Cargo arrived at offloading bay. Only the buyer can finalize delivery after inspecting weight and submitting their 6-digit OTP.
                      </div>
                    )}

                    {/* Farm Pickup Stops */}
                    <div className="space-y-2">
                      <div className="text-xs font-bold">Sequential Farm Pickups ({s.pickups?.length || 0})</div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {s.pickups?.map((p: any) => (
                          <div key={p.id} className="p-3 rounded-xl bg-[#FAF8F5] dark:bg-[#07130D] border border-[#DEECE2] dark:border-[#1A3F2E] text-xs flex items-center justify-between gap-2">
                            <div>
                              <div className="font-bold">Stop #{p.pickupSequence}: {p.pickupAddress}</div>
                              <div className="text-[11px] text-[#4C725E]">Manifest: {p.collectedQuantityKg} kg · Status: {p.status}</div>
                            </div>
                            {p.status !== 'LOADED' ? (
                              <button
                                onClick={() => {
                                  setPickupModal(p);
                                  setPickupForm({
                                    collectedQuantityKg: p.collectedQuantityKg,
                                    packageCount: p.packageCount || Math.max(1, Math.ceil(p.collectedQuantityKg / 50)),
                                    cargoCondition: 'GOOD',
                                    photoEvidenceUrl: '',
                                    notes: '',
                                  });
                                }}
                                className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-bold text-[11px] cursor-pointer"
                              >
                                Confirm Loading
                              </button>
                            ) : (
                              <span className="text-emerald-600 font-bold text-[11px]">Loaded ✓</span>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* TAB 4: COMPLETED & DISPUTED */}
        {activeTab === 'completed' && (
          <div className="space-y-4">
            {completedRuns.length === 0 ? (
              <div className="bg-white dark:bg-[#0B1E15] border border-[#DEECE2] dark:border-[#1A3F2E] rounded-2xl p-12 text-center text-xs text-[#4C725E]">
                No completed or historical shipments yet.
              </div>
            ) : (
              completedRuns.map((s) => (
                <div key={s.id} className="bg-white dark:bg-[#0B1E15] border border-[#DEECE2] dark:border-[#1A3F2E] rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-black text-sm">#{s.trackingNumber}</span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        s.status === 'DELIVERED' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                      }`}>
                        {s.status.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <div className="text-xs text-[#4C725E] mt-1">
                      {s.originCityName} &rarr; {s.destinationCityName} · {s.totalCargoWeightKg} kg · Delivered {s.actualDeliveryDate ? new Date(s.actualDeliveryDate).toLocaleDateString() : ''}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-black text-[#075C3B] dark:text-[#34D399]">
                      ETB {Number(s.totalTransportCost).toLocaleString()}
                    </div>
                    <div className="text-[11px] text-[#4C725E]">
                      {s.shipmentOrders?.length || 1} order(s)
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {/* TAB 5: COMMERCIAL FLEET VEHICLES */}
        {activeTab === 'vehicles' && (
          <div className="space-y-4">
            <div className="flex justify-between items-center">
              <h2 className="font-bold text-sm">Commercial Fleet Vehicles</h2>
              <button
                onClick={() => setIsVehicleModalOpen(true)}
                className="px-4 py-2 rounded-xl bg-[#075C3B] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" /> Register Truck
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {vehicles.map((v) => (
                <div key={v.id} className="bg-white dark:bg-[#0B1E15] border border-[#DEECE2] dark:border-[#1A3F2E] rounded-2xl p-5 space-y-3">
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="font-mono font-black text-base">{v.plateNumber}</div>
                      <div className="text-xs text-[#4C725E] dark:text-[#90B8A3]">
                        {VEHICLE_CATEGORY_LABELS[v.category] || v.category}
                      </div>
                    </div>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                      v.verificationStatus === 'VERIFIED' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                    }`}>
                      {v.verificationStatus}
                    </span>
                  </div>
                  <div className="text-xs space-y-1 text-[#4C725E] dark:text-[#90B8A3]">
                    <div>Max Payload: <strong>{v.payloadCapacityKg.toLocaleString()} kg</strong> · Volume: <strong>{v.usableCargoVolumeM3} m³</strong></div>
                    <div>Model: {v.makeModel || 'Commercial Carrier'} {v.hasRefrigeration ? '· ❄️ Refrigerated' : ''}</div>
                    <div>Operational Status: <strong>{v.status}</strong></div>
                  </div>
                  {v.status !== 'ASSIGNED' && v.status !== 'IN_TRANSIT' && (
                    <button
                      onClick={() => handleToggleVehicleStatus(v)}
                      disabled={busyId === v.id}
                      className="w-full py-2 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] text-xs font-bold cursor-pointer hover:bg-emerald-50 dark:hover:bg-white/5"
                    >
                      Mark {v.status === 'AVAILABLE' ? 'Maintenance' : 'Available'}
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 6: COMMERCIAL DRIVERS */}
        {activeTab === 'drivers' && (
          <div className="space-y-4">
            <div className="flex justify-between items-center">
              <h2 className="font-bold text-sm flex items-center gap-2">
                <Users className="w-4 h-4 text-emerald-600" /> Fleet Driver Roster
              </h2>
              <button
                onClick={() => setIsDriverModalOpen(true)}
                className="px-4 py-2 rounded-xl bg-[#075C3B] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" /> Add Commercial Driver
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {drivers.map((d) => (
                <div key={d.id} className="bg-white dark:bg-[#0B1E15] border border-[#DEECE2] dark:border-[#1A3F2E] rounded-2xl p-5 space-y-2.5 text-xs">
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="font-bold text-sm">{d.fullName}</div>
                      <div className="text-[#4C725E]">{d.phone}</div>
                    </div>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                      d.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-gray-200 text-gray-600'
                    }`}>
                      {d.isActive ? 'ACTIVE' : 'INACTIVE'}
                    </span>
                  </div>
                  <div className="text-[#4C725E] dark:text-[#90B8A3]">
                    License: <strong className="font-mono">{d.licenseNumber}</strong> ({d.licenseCategory})
                  </div>
                  {d.vehicle && <div>Assigned Truck: <strong className="font-mono">{d.vehicle.plateNumber}</strong></div>}
                  <button
                    onClick={() => handleToggleDriverActive(d)}
                    disabled={busyId === d.id}
                    className="w-full py-2 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] font-bold cursor-pointer"
                  >
                    {d.isActive ? 'Deactivate Driver' : 'Activate Driver'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 7: EARNINGS & SETTLEMENTS */}
        {activeTab === 'earnings' && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {[
                { label: 'Total Gross Freight', val: earnings.summary?.totalGrossFreight || 0 },
                { label: 'Pending In-Transit', val: earnings.summary?.pendingDelivery || 0 },
                { label: 'On Hold (Disputed)', val: earnings.summary?.onHoldDispute || 0 },
                { label: 'Eligible / Settled Net', val: (earnings.summary?.eligibleForPayout || 0) + (earnings.summary?.settledPayout || 0) },
              ].map((s, i) => (
                <div key={i} className="bg-white dark:bg-[#0B1E15] border border-[#DEECE2] dark:border-[#1A3F2E] rounded-2xl p-4">
                  <div className="text-[11px] font-bold text-[#4C725E]">{s.label}</div>
                  <div className="text-xl font-black mt-1">ETB {Number(s.val).toLocaleString()}</div>
                </div>
              ))}
            </div>

            <div className="bg-white dark:bg-[#0B1E15] border border-[#DEECE2] dark:border-[#1A3F2E] rounded-2xl overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#FAF8F5] dark:bg-[#07130D] border-b border-[#DEECE2] dark:border-[#1A3F2E] text-[10px] uppercase font-bold text-[#4C725E]">
                  <tr>
                    <th className="p-3.5">Shipment</th>
                    <th className="p-3.5">Corridor</th>
                    <th className="p-3.5">Freight Gross</th>
                    <th className="p-3.5">Commission</th>
                    <th className="p-3.5">Adjustment</th>
                    <th className="p-3.5">Net Payout</th>
                    <th className="p-3.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DEECE2] dark:divide-[#1A3F2E]">
                  {earnings.settlements?.length === 0 ? (
                    <tr><td colSpan={7} className="p-8 text-center text-[#4C725E]">No settlement records yet.</td></tr>
                  ) : (
                    earnings.settlements.map((st) => (
                      <tr key={st.id}>
                        <td className="p-3.5 font-mono font-bold">#{st.shipment?.trackingNumber}</td>
                        <td className="p-3.5">{st.shipment?.originCityName} &rarr; {st.shipment?.destinationCityName}</td>
                        <td className="p-3.5">ETB {Number(st.transportAmount).toLocaleString()}</td>
                        <td className="p-3.5">ETB {Number(st.platformCommission).toLocaleString()}</td>
                        <td className="p-3.5">ETB {Number(st.adjustmentAmount).toLocaleString()}</td>
                        <td className="p-3.5 font-black text-[#075C3B] dark:text-[#34D399]">ETB {Number(st.netCarrierPayout).toLocaleString()}</td>
                        <td className="p-3.5">
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-gray-100 dark:bg-white/10">
                            {st.status}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 8: COMPANY PROFILE */}
        {activeTab === 'profile' && (
          <form onSubmit={handleSaveProfile} className="max-w-2xl bg-white dark:bg-[#0B1E15] border border-[#DEECE2] dark:border-[#1A3F2E] rounded-2xl p-6 space-y-4">
            <h2 className="font-bold text-base flex items-center gap-2">
              <Building2 className="w-5 h-5 text-emerald-600" /> Transport Provider Profile &amp; Licensing
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block font-bold mb-1">Company Name *</label>
                <input required value={profileForm.companyName} onChange={(e) => setProfileForm({ ...profileForm, companyName: e.target.value })} className="w-full p-2.5 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] bg-[#FAF8F5] dark:bg-[#07130D]" />
              </div>
              <div>
                <label className="block font-bold mb-1">Contact Phone *</label>
                <input required value={profileForm.contactPhone} onChange={(e) => setProfileForm({ ...profileForm, contactPhone: e.target.value })} className="w-full p-2.5 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] bg-[#FAF8F5] dark:bg-[#07130D]" />
              </div>
              <div>
                <label className="block font-bold mb-1">Business License No</label>
                <input value={profileForm.businessLicenseNo} onChange={(e) => setProfileForm({ ...profileForm, businessLicenseNo: e.target.value })} className="w-full p-2.5 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] bg-[#FAF8F5] dark:bg-[#07130D]" />
              </div>
              <div>
                <label className="block font-bold mb-1">TIN Number</label>
                <input value={profileForm.tinNumber} onChange={(e) => setProfileForm({ ...profileForm, tinNumber: e.target.value })} className="w-full p-2.5 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] bg-[#FAF8F5] dark:bg-[#07130D]" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-bold mb-2">Operating Cities</label>
              <div className="flex flex-wrap gap-2">
                {ETHIOPIAN_CITIES.map((c) => {
                  const active = profileForm.operatingCities.includes(c.name);
                  return (
                    <button
                      type="button"
                      key={c.name}
                      onClick={() =>
                        setProfileForm({
                          ...profileForm,
                          operatingCities: active
                            ? profileForm.operatingCities.filter((x) => x !== c.name)
                            : [...profileForm.operatingCities, c.name],
                        })
                      }
                      className={`px-3 py-1 rounded-xl text-xs font-bold border cursor-pointer ${
                        active ? 'bg-[#075C3B] text-white border-[#075C3B]' : 'border-[#DEECE2] dark:border-[#1A3F2E]'
                      }`}
                    >
                      {c.name}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="grid sm:grid-cols-2 gap-4 text-xs border-t border-[#DEECE2] dark:border-[#1A3F2E] pt-4">
              <div>
                <label className="block font-bold mb-1">Business License Copy (PDF/Image)</label>
                <input
                  type="file"
                  accept="image/*,.pdf"
                  disabled={uploadingMedia}
                  onChange={(e) =>
                    handleUploadFile(
                      e.target.files?.[0],
                      (url) =>
                        setProfileForm((p) => ({
                          ...p,
                          verificationDocuments: { ...p.verificationDocuments, businessLicenseDocUrl: url },
                        })),
                      'provider_doc'
                    )
                  }
                  className="w-full text-[11px] file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-[#075C3B] file:text-white file:font-bold cursor-pointer"
                />
                {profileForm.verificationDocuments.businessLicenseDocUrl && (
                  <a
                    href={profileForm.verificationDocuments.businessLicenseDocUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 mt-1.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-400 underline"
                  >
                    <FileText className="w-3.5 h-3.5" /> View Uploaded License
                  </a>
                )}
              </div>
              <div>
                <label className="block font-bold mb-1">TIN Certificate (PDF/Image)</label>
                <input
                  type="file"
                  accept="image/*,.pdf"
                  disabled={uploadingMedia}
                  onChange={(e) =>
                    handleUploadFile(
                      e.target.files?.[0],
                      (url) =>
                        setProfileForm((p) => ({
                          ...p,
                          verificationDocuments: { ...p.verificationDocuments, tinDocUrl: url },
                        })),
                      'provider_doc'
                    )
                  }
                  className="w-full text-[11px] file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-[#075C3B] file:text-white file:font-bold cursor-pointer"
                />
                {profileForm.verificationDocuments.tinDocUrl && (
                  <a
                    href={profileForm.verificationDocuments.tinDocUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 mt-1.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-400 underline"
                  >
                    <FileText className="w-3.5 h-3.5" /> View Uploaded TIN Doc
                  </a>
                )}
              </div>
            </div>
            <button type="submit" disabled={busyId === 'profile' || uploadingMedia} className="px-6 py-2.5 rounded-xl bg-[#075C3B] text-white text-xs font-bold cursor-pointer disabled:opacity-60">
              {profile ? 'Save Profile Changes' : 'Register Company for Verification'}
            </button>
          </form>
        )}
      </main>

      {/* MODAL: ADD VEHICLE */}
      {isVehicleModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-[#0B1E15] rounded-2xl max-w-md w-full p-6 space-y-4 border border-[#DEECE2] dark:border-[#1A3F2E]">
            <div className="flex justify-between items-center">
              <h3 className="font-bold text-sm">Register Commercial Freight Truck</h3>
              <button onClick={() => setIsVehicleModalOpen(false)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleAddVehicle} className="space-y-3 text-xs">
              <input required placeholder="License Plate (e.g. ET-3-84920-AA)" value={vehicleForm.plateNumber} onChange={(e) => setVehicleForm({ ...vehicleForm, plateNumber: e.target.value })} className="w-full p-2.5 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] bg-[#FAF8F5] dark:bg-[#07130D]" />
              <select value={vehicleForm.category} onChange={(e) => setVehicleForm({ ...vehicleForm, category: e.target.value })} className="w-full p-2.5 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] bg-[#FAF8F5] dark:bg-[#07130D]">
                {VEHICLE_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <input type="number" required placeholder="Payload kg" value={vehicleForm.payloadCapacityKg} onChange={(e) => setVehicleForm({ ...vehicleForm, payloadCapacityKg: Number(e.target.value) })} className="w-full p-2.5 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] bg-[#FAF8F5] dark:bg-[#07130D]" />
                <input type="number" required placeholder="Volume m³" value={vehicleForm.usableCargoVolumeM3} onChange={(e) => setVehicleForm({ ...vehicleForm, usableCargoVolumeM3: Number(e.target.value) })} className="w-full p-2.5 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] bg-[#FAF8F5] dark:bg-[#07130D]" />
              </div>
              <input placeholder="Make & Model (e.g. Isuzu FSR)" value={vehicleForm.makeModel} onChange={(e) => setVehicleForm({ ...vehicleForm, makeModel: e.target.value })} className="w-full p-2.5 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] bg-[#FAF8F5] dark:bg-[#07130D]" />
              <label className="flex items-center gap-2 font-semibold">
                <input type="checkbox" checked={vehicleForm.hasRefrigeration} onChange={(e) => setVehicleForm({ ...vehicleForm, hasRefrigeration: e.target.checked })} />
                Active Cold-Chain Refrigeration Unit
              </label>
              <div>
                <label className="block font-bold mb-1">Registration Document</label>
                <input type="file" accept="image/*,.pdf" onChange={(e) => handleUploadFile(e.target.files?.[0], (url) => setVehicleForm((p) => ({ ...p, registrationDocUrl: url })), 'vehicle_reg')} className="text-[11px]" />
                {vehicleForm.registrationDocUrl && <span className="text-emerald-600 font-bold block mt-1">Uploaded ✓</span>}
              </div>
              <button type="submit" disabled={busyId === 'add-vehicle' || uploadingMedia} className="w-full py-2.5 rounded-xl bg-[#075C3B] text-white font-bold cursor-pointer">
                Submit Vehicle for Inspection
              </button>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: ADD DRIVER */}
      {isDriverModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-[#0B1E15] rounded-2xl max-w-md w-full p-6 space-y-4 border border-[#DEECE2] dark:border-[#1A3F2E]">
            <div className="flex justify-between items-center">
              <h3 className="font-bold text-sm">Add Commercial Driver</h3>
              <button onClick={() => setIsDriverModalOpen(false)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleAddDriver} className="space-y-3 text-xs">
              <input required placeholder="Driver Full Name" value={driverForm.fullName} onChange={(e) => setDriverForm({ ...driverForm, fullName: e.target.value })} className="w-full p-2.5 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] bg-[#FAF8F5] dark:bg-[#07130D]" />
              <input required placeholder="Mobile Phone (+251...)" value={driverForm.phone} onChange={(e) => setDriverForm({ ...driverForm, phone: e.target.value })} className="w-full p-2.5 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] bg-[#FAF8F5] dark:bg-[#07130D]" />
              <div className="grid grid-cols-2 gap-2">
                <input required placeholder="License Number" value={driverForm.licenseNumber} onChange={(e) => setDriverForm({ ...driverForm, licenseNumber: e.target.value })} className="w-full p-2.5 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] bg-[#FAF8F5] dark:bg-[#07130D]" />
                <input required placeholder="License Class" value={driverForm.licenseCategory} onChange={(e) => setDriverForm({ ...driverForm, licenseCategory: e.target.value })} className="w-full p-2.5 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] bg-[#FAF8F5] dark:bg-[#07130D]" />
              </div>
              <select value={driverForm.vehicleId} onChange={(e) => setDriverForm({ ...driverForm, vehicleId: e.target.value })} className="w-full p-2.5 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] bg-[#FAF8F5] dark:bg-[#07130D]">
                <option value="">Assign Primary Vehicle (Optional)</option>
                {vehicles.map((v) => <option key={v.id} value={v.id}>{v.plateNumber} ({VEHICLE_CATEGORY_LABELS[v.category]})</option>)}
              </select>
              <div>
                <label className="block font-bold mb-1">Driver Commercial License Copy</label>
                <input type="file" accept="image/*,.pdf" onChange={(e) => handleUploadFile(e.target.files?.[0], (url) => setDriverForm((p) => ({ ...p, licenseDocUrl: url })), 'driver_license')} className="text-[11px]" />
              </div>
              <button type="submit" disabled={busyId === 'add-driver' || uploadingMedia} className="w-full py-2.5 rounded-xl bg-[#075C3B] text-white font-bold cursor-pointer">
                Save Driver
              </button>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: ACCEPT SHIPMENT */}
      {acceptModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-[#0B1E15] rounded-2xl max-w-md w-full p-6 space-y-4 border border-[#DEECE2] dark:border-[#1A3F2E]">
            <div className="flex justify-between items-center">
              <h3 className="font-bold text-sm">Accept Load #{acceptModal.trackingNumber}</h3>
              <button onClick={() => setAcceptModal(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleAcceptShipment} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold mb-1">Select Verified Vehicle *</label>
                <select required value={selectedVehicleId} onChange={(e) => setSelectedVehicleId(e.target.value)} className="w-full p-2.5 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] bg-[#FAF8F5] dark:bg-[#07130D]">
                  <option value="">Choose vehicle...</option>
                  {vehicles
                    .filter((v) => v.verificationStatus === 'VERIFIED' && v.status === 'AVAILABLE')
                    .map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.plateNumber} — {v.payloadCapacityKg} kg {v.hasRefrigeration ? '(Cold-Chain)' : ''}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block font-bold mb-1">Assign Driver (Optional)</label>
                <select value={selectedDriverId} onChange={(e) => setSelectedDriverId(e.target.value)} className="w-full p-2.5 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] bg-[#FAF8F5] dark:bg-[#07130D]">
                  <option value="">Select active driver...</option>
                  {drivers.filter((d) => d.isActive).map((d) => <option key={d.id} value={d.id}>{d.fullName} ({d.phone})</option>)}
                </select>
              </div>
              <button type="submit" disabled={busyId === acceptModal.id} className="w-full py-2.5 rounded-xl bg-[#075C3B] text-white font-bold cursor-pointer">
                Confirm Claim &amp; Dispatch Schedule
              </button>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: CONFIRM FARM PICKUP */}
      {pickupModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-[#0B1E15] rounded-2xl max-w-md w-full p-6 space-y-4 border border-[#DEECE2] dark:border-[#1A3F2E]">
            <div className="flex justify-between items-center">
              <h3 className="font-bold text-sm">Confirm Stop #{pickupModal.pickupSequence} Collection</h3>
              <button onClick={() => setPickupModal(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleConfirmPickup} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold mb-1">Collected Net Weight (kg) *</label>
                <input type="number" step="0.1" required value={pickupForm.collectedQuantityKg} onChange={(e) => setPickupForm({ ...pickupForm, collectedQuantityKg: Number(e.target.value) })} className="w-full p-2.5 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] bg-[#FAF8F5] dark:bg-[#07130D]" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input type="number" min="1" placeholder="Crates / Sacks" value={pickupForm.packageCount} onChange={(e) => setPickupForm({ ...pickupForm, packageCount: Number(e.target.value) })} className="w-full p-2.5 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] bg-[#FAF8F5] dark:bg-[#07130D]" />
                <select value={pickupForm.cargoCondition} onChange={(e) => setPickupForm({ ...pickupForm, cargoCondition: e.target.value })} className="w-full p-2.5 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] bg-[#FAF8F5] dark:bg-[#07130D]">
                  <option value="GOOD">Good / Sealed</option>
                  <option value="ACCEPTABLE">Acceptable</option>
                </select>
              </div>
              <input placeholder="Seal / Gate Notes" value={pickupForm.notes} onChange={(e) => setPickupForm({ ...pickupForm, notes: e.target.value })} className="w-full p-2.5 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] bg-[#FAF8F5] dark:bg-[#07130D]" />
              <div>
                <label className="block font-bold mb-1">Loading Photo Proof (Optional)</label>
                <input type="file" accept="image/*" onChange={(e) => handleUploadFile(e.target.files?.[0], (url) => setPickupForm((p) => ({ ...p, photoEvidenceUrl: url })), 'pickup_photo')} className="text-[11px]" />
              </div>
              <button type="submit" disabled={busyId === pickupModal.id || uploadingMedia} className="w-full py-2.5 rounded-xl bg-indigo-600 text-white font-bold cursor-pointer">
                Record Gate Loading
              </button>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: REPORT ROADSIDE INCIDENT */}
      {incidentModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-[#0B1E15] rounded-2xl max-w-md w-full p-6 space-y-4 border border-[#DEECE2] dark:border-[#1A3F2E]">
            <div className="flex justify-between items-center">
              <h3 className="font-bold text-sm">Report Operational Incident (#{incidentModal.trackingNumber})</h3>
              <button onClick={() => setIncidentModal(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleReportIncident} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <select value={incidentForm.type} onChange={(e) => setIncidentForm({ ...incidentForm, type: e.target.value })} className="w-full p-2.5 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] bg-[#FAF8F5] dark:bg-[#07130D]">
                  <option value="DELAY">Traffic / Customs Delay</option>
                  <option value="BREAKDOWN">Vehicle Breakdown</option>
                  <option value="ROADBLOCK">Highway Closure / Weather</option>
                  <option value="CARGO_DAMAGE">Cargo Damage</option>
                </select>
                <select value={incidentForm.severity} onChange={(e) => setIncidentForm({ ...incidentForm, severity: e.target.value })} className="w-full p-2.5 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] bg-[#FAF8F5] dark:bg-[#07130D]">
                  <option value="LOW">Low</option>
                  <option value="MEDIUM">Medium</option>
                  <option value="HIGH">High</option>
                  <option value="CRITICAL">Critical</option>
                </select>
              </div>
              <input required placeholder="Incident Headline (e.g. Tire blowout near Mojo)" value={incidentForm.title} onChange={(e) => setIncidentForm({ ...incidentForm, title: e.target.value })} className="w-full p-2.5 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] bg-[#FAF8F5] dark:bg-[#07130D]" />
              <textarea rows={2} placeholder="Description and recovery status..." value={incidentForm.description} onChange={(e) => setIncidentForm({ ...incidentForm, description: e.target.value })} className="w-full p-2.5 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] bg-[#FAF8F5] dark:bg-[#07130D]" />
              <input type="number" step="0.5" placeholder="Estimated Delay (hours)" value={incidentForm.estimatedDelayHours} onChange={(e) => setIncidentForm({ ...incidentForm, estimatedDelayHours: Number(e.target.value) })} className="w-full p-2.5 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] bg-[#FAF8F5] dark:bg-[#07130D]" />
              <div>
                <label className="block font-bold mb-1">Photo Evidence (Optional)</label>
                <div className="flex items-center gap-2">
                  <input
                    type="file"
                    accept="image/*"
                    disabled={uploadingMedia}
                    onChange={(e) =>
                      handleUploadFile(
                        e.target.files?.[0],
                        (url) => setIncidentForm((p) => ({ ...p, photoEvidenceUrl: url })),
                        'incident_photo'
                      )
                    }
                    className="w-full text-[11px] file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-amber-600 file:text-white file:font-bold cursor-pointer"
                  />
                  {uploadingMedia && <Loader2 className="w-4 h-4 animate-spin text-amber-600 shrink-0" />}
                </div>
                {incidentForm.photoEvidenceUrl && (
                  <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-emerald-700 dark:text-emerald-400 font-semibold">
                    <Upload className="w-3.5 h-3.5" /> Evidence attached
                  </div>
                )}
              </div>
              <button type="submit" disabled={busyId === incidentModal.id || uploadingMedia} className="w-full py-2.5 rounded-xl bg-amber-600 text-white font-bold cursor-pointer disabled:opacity-60">
                Submit Incident &amp; Notify Dispatch
              </button>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: RELEASE ASSIGNMENT */}
      {releaseModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-[#0B1E15] rounded-2xl max-w-md w-full p-6 space-y-4 border border-[#DEECE2] dark:border-[#1A3F2E]">
            <div className="flex justify-between items-center">
              <h3 className="font-bold text-sm">Release Load #{releaseModal.trackingNumber}</h3>
              <button onClick={() => setReleaseModal(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <p className="text-xs text-[#4C725E] dark:text-[#90B8A3]">
              Explain why your fleet must release this assignment back to the open inter-city dispatch board.
            </p>
            <form onSubmit={handleConfirmReleaseShipment} className="space-y-3 text-xs">
              <textarea
                required
                rows={3}
                placeholder="Reason (e.g. Truck mechanical maintenance before farm departure)..."
                value={releaseReason}
                onChange={(e) => setReleaseReason(e.target.value)}
                className="w-full p-2.5 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] bg-[#FAF8F5] dark:bg-[#07130D]"
              />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setReleaseModal(null)} className="px-4 py-2 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] font-bold cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={busyId === releaseModal.id} className="px-4 py-2 rounded-xl bg-rose-600 text-white font-bold cursor-pointer disabled:opacity-60">
                  Release to Board
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: REASSIGN DRIVER */}
      {driverModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-[#0B1E15] rounded-2xl max-w-md w-full p-6 space-y-4 border border-[#DEECE2] dark:border-[#1A3F2E]">
            <div className="flex justify-between items-center">
              <h3 className="font-bold text-sm">Reassign Driver · #{driverModal.shipment.trackingNumber}</h3>
              <button onClick={() => setDriverModal(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleReassignDriver} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold mb-1">Active Fleet Driver *</label>
                <select
                  required
                  value={driverModal.driverId}
                  onChange={(e) => setDriverModal({ ...driverModal, driverId: e.target.value })}
                  className="w-full p-2.5 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] bg-[#FAF8F5] dark:bg-[#07130D]"
                >
                  <option value="">-- Select active driver --</option>
                  {drivers.filter((d) => d.isActive).map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.fullName} · {d.phone} ({d.licenseNumber})
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setDriverModal(null)} className="px-4 py-2 rounded-xl border border-[#DEECE2] dark:border-[#1A3F2E] font-bold cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={busyId === driverModal.shipment.id || !driverModal.driverId} className="px-4 py-2 rounded-xl bg-[#075C3B] text-white font-bold cursor-pointer disabled:opacity-60">
                  Update Driver
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default function TransportPortalPage() {
  return (
    <RouteGuard allowedRoles={['TRANSPORT_PROVIDER', 'DELIVERY_WORKER', 'ADMIN', 'SUPERADMIN']}>
      <TransportPortalContent />
    </RouteGuard>
  );
}
