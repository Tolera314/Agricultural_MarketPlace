'use client';

import React, { useCallback, useEffect, useMemo, useState, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useParams, usePathname, useSearchParams } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { WorkerBottomNav } from '@/components/layout/MobileBottomNav';
import { PaginationBar } from '@/components/ui/PaginationBar';
import { UserAvatar } from '@/components/ui/UserAvatar';
import {
  LayoutDashboard,
  Package,
  Truck,
  DollarSign,
  User,
  Settings,
  Bell,
  ChevronDown,
  LogOut,
  Lock,
  Menu,
  X,
  Star,
  MapPin,
  Navigation,
  CheckCircle2,
  Clock,
  AlertCircle,
  RefreshCw,
  ChevronRight,
  Bike,
  Activity,
  Loader2,
  Headphones,
  Check,
  Send,
  PhoneCall,
  ShieldCheck,
  ShieldAlert,
  Search,
  SlidersHorizontal,
  Compass,
  Sparkles,
  AlertTriangle,
  ArrowRight,
  Receipt,
  CheckCheck,
  Layers,
  GitMerge,
  TrendingDown,
} from 'lucide-react';
import { ThemeToggle } from '@/components/layout/ThemeToggle';
import { LanguageSelector } from '@/components/layout/LanguageSelector';
import { LocationShareWidget } from '@/components/location/LocationShareWidget';
import { LocationConsentModal } from '@/components/location/LocationConsentModal';
import { AdminLocationViewModal } from '@/components/location/AdminLocationViewModal';
import { ActiveDeliverySection } from '@/components/worker/ActiveDeliverySection';
import { CodReconciliationModal } from '@/components/worker/CodReconciliationModal';
import { ReportIncidentModal } from '@/components/worker/ReportIncidentModal';
import { IntercityFreightSection } from '@/components/worker/IntercityFreightSection';
import { workerApi } from '@/lib/workerApi';
import { getAccessToken, logout } from '@/lib/auth';
import { flushOfflineQueue, getOfflineQueue } from '@/lib/offlineQueue';
import { useWorkerLocationBroadcast } from '@/hooks/useLiveTracking';
import { RatingSummary } from '@/components/ratings/RatingSummary';
import { RatingDistribution } from '@/components/ratings/RatingDistribution';
import { RatingReviewList } from '@/components/ratings/RatingReviewList';
import {
  LocationMap,
  DeliveryWorkerMarker,
  FarmerMapMarker,
  CustomerLocationMarker,
  LiveTrackingMap,
  LocationStatusIndicator,
} from '@/components/map';
import type {
  DashboardData,
  DeliveryOffer,
  DeliveryJob,
  DeliveryStatus,
} from '@/types/worker';

// ─── Constants & Metadata ─────────────────────────────────────

const NAV_ITEMS = [
  { key: 'dashboard', label: 'Overview', icon: LayoutDashboard },
  { key: 'offers', label: 'Delivery Requests', icon: Package, badgeKey: 'availableOrders' },
  { key: 'intercity', label: 'Inter-City Freight', icon: Layers, badgeKey: 'intercityBadge' },
  { key: 'active', label: 'Active Delivery', icon: Navigation, badgeKey: 'hasActive' },
  { key: 'deliveries', label: 'My Deliveries', icon: Truck },
  { key: 'earnings', label: 'Earnings & COD', icon: DollarSign, badgeKey: 'hasCod' },
  { key: 'vehicle', label: 'Availability & GPS', icon: MapPin },
  { key: 'notifications', label: 'Notifications', icon: Bell, badgeKey: 'notifications' },
  { key: 'incidents', label: 'Support & Incidents', icon: ShieldAlert },
  { key: 'settings', label: 'Settings', icon: Settings },
] as const;

type NavKey = (typeof NAV_ITEMS)[number]['key'];

const STATUS_LABELS: Record<DeliveryStatus, string> = {
  UNASSIGNED: 'Unassigned',
  BROADCASTING: 'Broadcasting',
  ASSIGNED: 'Assigned',
  HEADING_TO_PICKUP: 'Heading to Pickup',
  PICKED_UP: 'Picked Up',
  EN_ROUTE: 'En Route',
  DELIVERED: 'Delivered',
  FAILED: 'Failed',
  CANCELLED: 'Cancelled',
};

// ─── Helper Functions ─────────────────────────────────────────

function formatCurrency(val: string | number | null | undefined): string {
  if (val === null || val === undefined) return 'ETB 0';
  const n = typeof val === 'string' ? parseFloat(val) : val;
  if (isNaN(n)) return 'ETB 0';
  return `ETB ${n.toLocaleString('en-ET', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
}

// ─── Default Reference Requests ────────────────────────────────

interface NearbyRequestItem {
  id: string;
  title: string;
  distance: string;
  location: string;
  fee: number;
  weightKg: number;
  timerMinutes: number;
  image: string;
  accepted?: boolean;
}

// ─── Metric Card Component ─────────────────────────────────────

function DashboardMetricCard({
  icon,
  label,
  value,
  sub,
  badge,
  iconBg,
  iconColor,
}: {
  icon: React.ReactNode;
  label: string;
  value: React.ReactNode;
  sub?: string;
  badge?: string;
  iconBg: string;
  iconColor: string;
}) {
  return (
    <div className="bg-white dark:bg-[#0D2118] rounded-2xl border border-[#E3EDE6] dark:border-[#1E4130] p-4 sm:p-5 shadow-[0_2px_8px_rgba(10,40,25,0.03)] hover:shadow-md transition-all flex flex-col justify-between min-h-[110px]">
      <div className="flex items-center justify-between">
        <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${iconBg} ${iconColor} dark:bg-[#163828] dark:text-[#34D399]`}>
          {icon}
        </div>
        {badge && (
          <span className="text-[11px] font-bold text-[#088647] dark:text-[#34D399] bg-[#E5F7ED] dark:bg-[#133A27] px-2 py-0.5 rounded-full flex items-center gap-0.5">
            {badge}
          </span>
        )}
      </div>

      <div className="mt-3">
        <p className="text-[11px] uppercase tracking-wider text-[#6B8B7B] dark:text-[#88B8A0] font-semibold">{label}</p>
        <div className="flex items-baseline gap-2 mt-0.5">
          <p className="text-xl sm:text-2xl font-black text-[#0B3322] dark:text-[#EEFAF3] leading-tight tracking-tight">{value}</p>
          {sub && <span className="text-xs text-[#7B998A] dark:text-[#6E9581] font-medium">{sub}</span>}
        </div>
      </div>
    </div>
  );
}

// ─── Visual Route Map Card ─────────────────────────────────────

function RouteCardVisual({
  deliveriesCount = 0,
  distanceKm = 'Distance unavailable',
  activeJob,
  workerCoords,
  onOpenRouteModal,
}: {
  deliveriesCount?: number;
  distanceKm?: string;
  activeJob?: any | null;
  workerCoords?: { latitude: number; longitude: number; heading?: number | null } | null;
  onOpenRouteModal: () => void;
}) {
  const pickupLat = Number(activeJob?.pickupLatitude);
  const pickupLng = Number(activeJob?.pickupLongitude);
  const dropoffLat = Number(activeJob?.dropoffLatitude);
  const dropoffLng = Number(activeJob?.dropoffLongitude);
  const hasPickup = Number.isFinite(pickupLat) && Number.isFinite(pickupLng) && pickupLat !== 0;
  const hasDropoff = Number.isFinite(dropoffLat) && Number.isFinite(dropoffLng) && dropoffLat !== 0;

  const bounds = [
    ...(workerCoords ? [workerCoords] : []),
    ...(hasPickup ? [{ latitude: pickupLat, longitude: pickupLng }] : []),
    ...(hasDropoff ? [{ latitude: dropoffLat, longitude: dropoffLng }] : []),
  ];

  return (
    <div className="bg-white dark:bg-[#0D2118] rounded-2xl border border-[#E3EDE6] dark:border-[#1E4130] p-4 sm:p-5 shadow-[0_2px_8px_rgba(10,40,25,0.03)] flex flex-col justify-between">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-bold text-[#0B3322] dark:text-[#EEFAF3]">Today&apos;s Route Map</h3>
        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#E8F8EE] dark:bg-[#133A27] text-[#075C3B] dark:text-[#34D399]">
          {workerCoords ? 'Live GPS' : 'Awaiting GPS'}
        </span>
      </div>

      <LocationMap
        center={workerCoords || (hasPickup ? { latitude: pickupLat, longitude: pickupLng } : null)}
        boundsPoints={bounds.length >= 2 ? bounds : undefined}
        heightClassName="h-44"
        showNavigationControls={false}
      >
        {workerCoords && (
          <DeliveryWorkerMarker
            latitude={workerCoords.latitude}
            longitude={workerCoords.longitude}
            heading={workerCoords.heading ?? null}
            workerName="You (Courier)"
          />
        )}
        {hasPickup && (
          <FarmerMapMarker
            latitude={pickupLat}
            longitude={pickupLng}
            farmName={activeJob?.pickupLocation || 'Pickup Point'}
          />
        )}
        {hasDropoff && (
          <CustomerLocationMarker
            latitude={dropoffLat}
            longitude={dropoffLng}
            addressLabel={activeJob?.dropoffAddress || 'Destination'}
          />
        )}
      </LocationMap>

      <div className="flex items-center justify-between text-xs text-[#517663] dark:text-[#88B8A0] font-semibold mt-3 px-1">
        <span className="flex items-center gap-1.5">
          <Package className="w-4 h-4 text-[#075C3B] dark:text-[#34D399]" />
          {deliveriesCount} deliveries
        </span>
        <span className="flex items-center gap-1.5 text-[#0B3322] dark:text-[#EEFAF3] font-bold">
          <Navigation className="w-3.5 h-3.5 text-[#075C3B] dark:text-[#34D399]" />
          {distanceKm}
        </span>
      </div>

      <button
        onClick={onOpenRouteModal}
        className="mt-3.5 w-full py-2.5 rounded-xl border border-[#BDE0CB] dark:border-[#224A37] text-[#075C3B] dark:text-[#34D399] hover:bg-[#EAF6EF] dark:hover:bg-[#163828] hover:border-[#075C3B] dark:hover:border-[#34D399] font-bold text-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
      >
        <span>View Full Route &amp; ETA</span>
      </button>
    </div>
  );
}

// ─── Vehicle Card Component ───────────────────────────────────

function VehicleCard({
  vehicleType = 'Unregistered Vehicle',
  capacityKg = 0,
  plate = 'Not set',
  onEdit,
}: {
  vehicleType?: string;
  capacityKg?: number;
  plate?: string;
  onEdit: () => void;
}) {
  return (
    <div className="bg-white dark:bg-[#0D2118] rounded-2xl border border-[#E3EDE6] dark:border-[#1E4130] p-4 sm:p-5 shadow-[0_2px_8px_rgba(10,40,25,0.03)] flex flex-col justify-between">
      <div className="flex items-center justify-between mb-2">
        <h3 className="text-sm font-bold text-[#0B3322] dark:text-[#EEFAF3]">Your Vehicle</h3>
        <button
          onClick={onEdit}
          className="text-xs text-[#075C3B] dark:text-[#34D399] font-bold hover:underline cursor-pointer flex items-center gap-1"
        >
          <span>Edit</span>
        </button>
      </div>

      <div className="flex items-center gap-3.5 mt-1">
        <div className="w-11 h-11 rounded-xl bg-[#E8F6EE] dark:bg-[#163828] flex items-center justify-center text-[#075C3B] dark:text-[#34D399] shrink-0">
          <Bike className="w-6 h-6" />
        </div>
        <div>
          <p className="text-sm font-bold text-[#0B3322] dark:text-[#EEFAF3]">{vehicleType}</p>
          <p className="text-xs text-[#6B8B7B] dark:text-[#88B8A0] font-medium">Capacity: {capacityKg} kg</p>
          {plate && <p className="text-[11px] text-[#8EA89B] dark:text-[#6E9581] font-mono mt-0.5">{plate}</p>}
        </div>
      </div>
    </div>
  );
}

// ─── Nearby Requests Card ──────────────────────────────────────

function NearbyDeliveryRequestsCard({
  requests,
  isVerified = true,
  onAccept,
  onViewAll,
}: {
  requests: NearbyRequestItem[];
  isVerified?: boolean;
  onAccept: (req: NearbyRequestItem) => void;
  onViewAll: () => void;
}) {
  return (
    <div className="bg-white dark:bg-[#0D2118] rounded-2xl border border-[#E3EDE6] dark:border-[#1E4130] p-4 sm:p-5 shadow-[0_2px_8px_rgba(10,40,25,0.03)]">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-sm font-bold text-[#0B3322] dark:text-[#EEFAF3]">Nearby Delivery Requests</h3>
        <button
          onClick={onViewAll}
          className="text-xs text-[#075C3B] dark:text-[#34D399] font-bold hover:underline cursor-pointer"
        >
          View all
        </button>
      </div>

      <div className="divide-y divide-[#EDF5F0] dark:divide-[#1A3326]">
        {requests.map(item => (
          <div
            key={item.id}
            className="py-3.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3 group transition-colors hover:bg-[#F9FCFA] dark:hover:bg-[#122A1E]/50 rounded-xl px-2 -mx-2"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="relative w-12 h-12 rounded-full overflow-hidden shrink-0 border border-[#E2ECE5] dark:border-[#1E4130] bg-slate-100 dark:bg-slate-800">
                <img
                  src={item.image}
                  alt={item.title}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                />
              </div>

              <div className="min-w-0">
                <h4 className="text-sm font-bold text-[#0B3322] dark:text-[#EEFAF3] truncate">{item.title}</h4>
                <p className="text-xs text-[#6B8B7B] dark:text-[#88B8A0] mt-0.5">
                  {item.distance} &bull; {item.location}
                </p>
                <p className="text-xs font-bold text-[#0B3322] dark:text-[#EEFAF3] mt-0.5">
                  ETB {item.fee} &bull; {item.weightKg} kg
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              {item.accepted ? (
                <span className="px-3 py-1.5 rounded-lg bg-[#E7F7ED] dark:bg-[#133A27] text-[#088647] dark:text-[#34D399] text-xs font-bold flex items-center gap-1">
                  <Check className="w-3.5 h-3.5" />
                  Accepted
                </span>
              ) : (
                <button
                  onClick={() => onAccept(item)}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all shadow-xs cursor-pointer flex items-center gap-1 ${!isVerified
                    ? 'bg-amber-100 hover:bg-amber-200 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-800'
                    : 'bg-[#075C3B] dark:bg-[#10B981] hover:bg-[#05462D] dark:hover:bg-[#059669] active:scale-95 text-white dark:text-[#062417]'
                    }`}
                  title={!isVerified ? 'Courier verification required to accept orders' : 'Accept order'}
                >
                  {!isVerified && <Lock className="w-3 h-3 text-amber-700 dark:text-amber-400" />}
                  <span>{!isVerified ? 'Accept (Locked)' : 'Accept'}</span>
                </button>
              )}
              <span className="text-xs text-[#7B998A] dark:text-[#6E9581] font-medium min-w-[36px] text-right">
                {item.timerMinutes} min
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── Recent Activity Card ──────────────────────────────────────

function RecentActivityCard({
  activities,
  onViewAll,
}: {
  activities?: { id: string; title: string; subtitle: string; fee?: string; time: string }[];
  onViewAll?: () => void;
}) {
  const items = activities || [];

  return (
    <div className="bg-white dark:bg-[#0D2118] rounded-2xl border border-[#E3EDE6] dark:border-[#1E4130] p-4 sm:p-5 shadow-[0_2px_8px_rgba(10,40,25,0.03)]">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-bold text-[#0B3322] dark:text-[#EEFAF3]">Recent Activity</h3>
        <button
          onClick={onViewAll}
          className="text-xs text-[#075C3B] dark:text-[#34D399] font-bold hover:underline cursor-pointer"
        >
          View all
        </button>
      </div>

      {items.length === 0 ? (
        <div className="py-6 text-center text-xs text-gray-400 dark:text-gray-500">
          <Truck className="w-6 h-6 mx-auto mb-1 text-gray-300 dark:text-gray-600" />
          <p className="font-semibold text-gray-600 dark:text-gray-300">No delivery activity yet today</p>
          <p className="text-[11px] text-gray-400 mt-0.5">Completed and en-route deliveries will be logged here.</p>
        </div>
      ) : (
        <div className="divide-y divide-[#EDF5F0] dark:divide-[#1A3326]">
          {items.map(item => (
            <div key={item.id} className="py-3 first:pt-1 last:pb-0 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-full bg-[#EBF5EE] dark:bg-[#163828] text-[#075C3B] dark:text-[#34D399] flex items-center justify-center shrink-0">
                  <Truck className="w-4 h-4" />
                </div>
                <div>
                  <p className="text-xs font-bold text-[#0B3322] dark:text-[#EEFAF3]">{item.title}</p>
                  <p className="text-[11px] text-[#6B8B7B] dark:text-[#88B8A0] mt-0.5">{item.subtitle}</p>
                </div>
              </div>

              <div className="flex items-center gap-3 text-right">
                <div>
                  {item.fee && <p className="text-xs font-bold text-[#0B3322] dark:text-[#EEFAF3]">{item.fee}</p>}
                  <p className="text-[11px] text-[#8EA89B] dark:text-[#6E9581]">{item.time}</p>
                </div>
                <ChevronRight className="w-4 h-4 text-[#A0BAAC] dark:text-[#4A705E]" />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Modal: View Full Route ───────────────────────────────────

function FullRouteModal({
  open,
  onClose,
  activeJob,
  todayJobs = [],
  nearbyRequests = [],
}: {
  open: boolean;
  onClose: () => void;
  activeJob?: any | null;
  todayJobs?: any[];
  nearbyRequests?: NearbyRequestItem[];
}) {
  if (!open) return null;

  const stops: Array<{
    step: number;
    type: string;
    location: string;
    product: string;
    contact: string;
    status: string;
  }> = [];

  if (activeJob) {
    stops.push({
      step: stops.length + 1,
      type: 'Pickup',
      location: activeJob.pickupAddress || 'Assigned Farm Hub',
      product: `${activeJob.product || 'Agricultural Order'}${activeJob.quantityKg ? ` (${activeJob.quantityKg} kg)` : ''}`,
      contact: activeJob.farmerName ? `Farmer: ${activeJob.farmerName}` : 'Farmer Pickup Point',
      status: activeJob.status === 'ASSIGNED' || activeJob.status === 'HEADING_TO_PICKUP' ? 'Current Stop' : 'Picked Up',
    });
    stops.push({
      step: stops.length + 1,
      type: 'Dropoff',
      location: activeJob.dropoffAddress || 'Buyer Delivery Address',
      product: activeJob.product || 'Order Delivery',
      contact: activeJob.buyerName ? `Buyer: ${activeJob.buyerName}` : 'Buyer Destination',
      status: STATUS_LABELS[activeJob.status as DeliveryStatus] || activeJob.status,
    });
  }

  for (const j of todayJobs) {
    if (activeJob && j.id === activeJob.id) continue;
    stops.push({
      step: stops.length + 1,
      type: j.status === 'DELIVERED' ? 'Completed' : 'Scheduled',
      location: j.dropoffAddress || 'Local Delivery Route',
      product: j.product || 'Produce Batch',
      contact: j.deliveryFee ? `Fee: ETB ${j.deliveryFee}` : 'Assigned Job',
      status: STATUS_LABELS[j.status as DeliveryStatus] || j.status,
    });
  }

  if (stops.length === 0) {
    for (const req of nearbyRequests.filter((r) => !r.accepted).slice(0, 3)) {
      stops.push({
        step: stops.length + 1,
        type: 'Available Offer',
        location: req.location,
        product: `${req.title} (${req.weightKg} kg)`,
        contact: `Payout: ETB ${req.fee}`,
        status: req.distance,
      });
    }
  }

  const totalEstimatedFee =
    (activeJob?.deliveryFee ? Number(activeJob.deliveryFee) : 0) +
    todayJobs
      .filter((j) => !activeJob || j.id !== activeJob.id)
      .reduce((sum, j) => sum + Number(j.deliveryFee || 0), 0);

  const primaryDestination = stops[0]?.location || 'Ethiopia';

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-[#0D2118] max-w-lg w-full h-full overflow-hidden shadow-2xl border-l border-[#E3EDE6] dark:border-[#1E4130] flex flex-col animate-in slide-in-from-right duration-200"
        onClick={e => e.stopPropagation()}
      >
        <div className="px-6 py-4 bg-[#083827] dark:bg-[#062419] text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Compass className="w-5 h-5 text-emerald-400" />
            <div>
              <h3 className="text-base font-bold">Route Stops Overview</h3>
              <p className="text-xs text-emerald-200">
                {stops.length} {stops.length === 1 ? 'Stop' : 'Stops'} Loaded
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-4">
          {activeJob?.id && (
            <LiveTrackingMap
              targetId={activeJob.id}
              title="Interactive Stop Navigation & Distance"
              heightClassName="h-56"
            />
          )}

          <div className="bg-[#E8F6EE] dark:bg-[#133A27] p-3 rounded-2xl flex items-center justify-between text-xs font-bold text-[#075C3B] dark:text-[#34D399]">
            <span>{activeJob ? `Active Job #${String(activeJob.orderId || activeJob.id).slice(0, 8)}` : 'Live Dispatch Overview'}</span>
            <span>{totalEstimatedFee > 0 ? `Route Payout: ETB ${totalEstimatedFee.toLocaleString()}` : `${stops.length} Open Nearby`}</span>
          </div>

          {stops.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#6B8B7B] dark:text-[#88B8A0] bg-[#F9FCFA] dark:bg-[#12281E] rounded-2xl border border-[#E6F0EA] dark:border-[#1C3E2C]">
              No active deliveries or open route stops available right now. Go online to receive broadcast offers.
            </div>
          ) : (
            <div className="space-y-3 relative pl-4 before:absolute before:left-6 before:top-3 before:bottom-3 before:w-0.5 before:bg-[#D4E8DC] dark:before:bg-[#1E4130]">
              {stops.map(s => (
                <div key={`${s.step}-${s.type}`} className="relative flex items-start gap-3 bg-[#F9FCFA] dark:bg-[#12281E] p-3.5 rounded-2xl border border-[#E6F0EA] dark:border-[#1C3E2C]">
                  <div className="w-6 h-6 rounded-full bg-[#075C3B] text-white text-xs font-bold flex items-center justify-center shrink-0 z-10">
                    {s.step}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#075C3B] dark:text-[#34D399] bg-[#E3F4EA] dark:bg-[#163828] px-2 py-0.5 rounded-md">
                        {s.type}
                      </span>
                      <span className="text-[11px] text-[#6B8B7B] dark:text-[#88B8A0] font-medium">{s.status}</span>
                    </div>
                    <p className="text-sm font-bold text-[#0B3322] dark:text-[#EEFAF3] mt-1">{s.location}</p>
                    <p className="text-xs text-[#517663] dark:text-[#97C2AC] mt-0.5 font-medium">{s.product}</p>
                    <p className="text-[11px] text-[#7B998A] dark:text-[#6E9581] mt-0.5">{s.contact}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="p-5 border-t border-[#E3EDE6] dark:border-[#1E4130] flex gap-3 bg-slate-50 dark:bg-[#0A1812]">
          <button
            onClick={onClose}
            className="flex-1 py-2.5 rounded-xl border border-[#D5E2DA] dark:border-[#1E4130] text-xs font-bold text-[#375747] dark:text-[#88B8A0] hover:bg-white dark:hover:bg-[#12281E] transition-colors cursor-pointer"
          >
            Close
          </button>
          <button
            disabled={stops.length === 0}
            onClick={() => {
              window.open(
                `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(primaryDestination)}`,
                '_blank'
              );
              onClose();
            }}
            className="flex-1 py-2.5 rounded-xl bg-[#075C3B] hover:bg-[#05462D] disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-sm"
          >
            <Navigation className="w-4 h-4" />
            <span>Launch Navigation</span>
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Modal: Edit Vehicle ──────────────────────────────────────

function EditVehicleModal({
  open,
  onClose,
  initialType = 'MOTORCYCLE',
  initialCapacity = 0,
  initialPlate = '',
  initialVolumeM3 = 0,
  initialRefrigeration = false,
  onSave,
}: {
  open: boolean;
  onClose: () => void;
  initialType?: string;
  initialCapacity?: number;
  initialPlate?: string;
  initialVolumeM3?: number;
  initialRefrigeration?: boolean;
  onSave: (data: {
    vehicleType: string;
    capacityKg: number;
    plate: string;
    usableCargoVolumeM3?: number;
    hasRefrigeration?: boolean;
  }) => void;
}) {
  const [vehicleType, setVehicleType] = useState(initialType);
  const [capacityKg, setCapacityKg] = useState(initialCapacity);
  const [plate, setPlate] = useState(initialPlate);
  const [volumeM3, setVolumeM3] = useState(initialVolumeM3);
  const [hasRefrigeration, setHasRefrigeration] = useState(initialRefrigeration);

  useEffect(() => {
    if (open) {
      setVehicleType(initialType);
      setCapacityKg(initialCapacity);
      setPlate(initialPlate);
      setVolumeM3(initialVolumeM3);
      setHasRefrigeration(initialRefrigeration);
    }
  }, [open, initialType, initialCapacity, initialPlate, initialVolumeM3, initialRefrigeration]);

  if (!open) return null;
  const isTruckType = ['PICKUP_TRUCK', 'TRUCK'].includes(vehicleType);

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-[#0D2118] max-w-sm w-full h-full overflow-y-auto shadow-2xl border-l border-[#E3EDE6] dark:border-[#1E4130] flex flex-col animate-in slide-in-from-right duration-200"
        onClick={e => e.stopPropagation()}
      >
        <div className="px-6 py-4 bg-[#083827] dark:bg-[#062419] text-white flex items-center justify-between">
          <h3 className="text-base font-bold">Edit Vehicle Details</h3>
          <button onClick={onClose} className="text-white/80 hover:text-white cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div>
            <label className="text-xs font-bold text-[#0B3322] dark:text-[#EEFAF3] block mb-1">Vehicle Type</label>
            <select
              value={vehicleType}
              onChange={e => setVehicleType(e.target.value)}
              className="w-full text-xs font-medium bg-[#F2F7F4] dark:bg-[#12281E] border border-[#D7E6DD] dark:border-[#1E4130] rounded-xl px-3 py-2.5 text-[#0B3322] dark:text-[#EEFAF3] focus:outline-none focus:border-[#075C3B]"
            >
              <option value="MOTORCYCLE">Motorcycle</option>
              <option value="PICKUP_TRUCK">Pickup Truck (Local &amp; Inter-City)</option>
              <option value="THREE_WHEELER">Three-Wheeler (Bajaj)</option>
              <option value="BICYCLE">Bicycle</option>
              <option value="TRUCK">Heavy Truck (Local Bulk &amp; Inter-City)</option>
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-[#0B3322] dark:text-[#EEFAF3] block mb-1">Max Capacity (kg)</label>
              <input
                type="number"
                value={capacityKg}
                onChange={e => setCapacityKg(Number(e.target.value))}
                className="w-full text-xs font-medium bg-[#F2F7F4] dark:bg-[#12281E] border border-[#D7E6DD] dark:border-[#1E4130] rounded-xl px-3 py-2 text-[#0B3322] dark:text-[#EEFAF3] focus:outline-none focus:border-[#075C3B]"
              />
            </div>
            {isTruckType && (
              <div>
                <label className="text-xs font-bold text-[#0B3322] dark:text-[#EEFAF3] block mb-1">Volume (m³)</label>
                <input
                  type="number"
                  step="0.5"
                  value={volumeM3}
                  onChange={e => setVolumeM3(Number(e.target.value))}
                  className="w-full text-xs font-medium bg-[#F2F7F4] dark:bg-[#12281E] border border-[#D7E6DD] dark:border-[#1E4130] rounded-xl px-3 py-2 text-[#0B3322] dark:text-[#EEFAF3] focus:outline-none focus:border-[#075C3B]"
                />
              </div>
            )}
          </div>

          <div>
            <label className="text-xs font-bold text-[#0B3322] dark:text-[#EEFAF3] block mb-1">License Plate Number</label>
            <input
              type="text"
              value={plate}
              onChange={e => setPlate(e.target.value.toUpperCase())}
              className="w-full text-xs font-medium bg-[#F2F7F4] dark:bg-[#12281E] border border-[#D7E6DD] dark:border-[#1E4130] rounded-xl px-3 py-2 text-[#0B3322] dark:text-[#EEFAF3] focus:outline-none focus:border-[#075C3B]"
            />
          </div>

          {isTruckType && (
            <label className="flex items-center gap-2 text-xs font-semibold text-[#0B3322] dark:text-[#EEFAF3] cursor-pointer">
              <input
                type="checkbox"
                checked={hasRefrigeration}
                onChange={e => setHasRefrigeration(e.target.checked)}
                className="accent-[#075C3B] w-4 h-4 rounded"
              />
              <span>Cold-Chain Refrigeration Equipped</span>
            </label>
          )}
        </div>

        <div className="p-4 border-t border-[#E3EDE6] dark:border-[#1E4130] flex gap-2 bg-slate-50 dark:bg-[#0A1812]">
          <button
            onClick={onClose}
            className="flex-1 py-2.5 rounded-xl border border-[#D5E2DA] dark:border-[#1E4130] text-xs font-bold text-[#375747] dark:text-[#88B8A0] hover:bg-white dark:hover:bg-[#12281E] transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            onClick={() => {
              onSave({
                vehicleType,
                capacityKg,
                plate,
                ...(isTruckType && volumeM3 > 0 ? { usableCargoVolumeM3: volumeM3 } : {}),
                hasRefrigeration: isTruckType ? hasRefrigeration : false,
              });
              onClose();
            }}
            className="flex-1 py-2.5 rounded-xl bg-[#075C3B] hover:bg-[#05462D] text-white text-xs font-bold transition-colors cursor-pointer"
          >
            Save Vehicle
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Modal: Contact Support ───────────────────────────────────

function ContactSupportModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [subject, setSubject] = useState('Driver Support Request');
  const [msg, setMsg] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  if (!open) return null;

  const handleSubmitSupport = async () => {
    if (!msg.trim() || sending) return;
    setSending(true);
    setSendError(null);
    try {
      await workerApi.submitSupportTicket({
        subject: subject.trim() || 'Driver Support Request',
        message: msg.trim(),
      });
      setSent(true);
      setMsg('');
      setTimeout(() => {
        setSent(false);
        onClose();
      }, 1600);
    } catch (err: any) {
      setSendError(err?.message || 'Failed to submit support ticket.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-[#0D2118] max-w-sm w-full h-full overflow-y-auto shadow-2xl border-l border-[#E3EDE6] dark:border-[#1E4130] flex flex-col animate-in slide-in-from-right duration-200"
        onClick={e => e.stopPropagation()}
      >
        <div className="px-6 py-4 bg-[#083827] dark:bg-[#062419] text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Headphones className="w-5 h-5 text-emerald-400" />
            <h3 className="text-base font-bold">AgriMarket Driver Support</h3>
          </div>
          <button onClick={onClose} className="text-white/80 hover:text-white cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="bg-[#EBF7F0] dark:bg-[#133A27] p-3 rounded-2xl text-xs text-[#075C3B] dark:text-[#34D399] space-y-1">
            <p className="font-bold flex items-center gap-1.5">
              <PhoneCall className="w-3.5 h-3.5" />
              AgriMarket Dispatch Operations Desk
            </p>
            <p className="text-[11px] text-[#4F7360] dark:text-[#88B8A0]">Tickets are routed directly to operations administrators.</p>
          </div>

          <div>
            <label className="text-xs font-bold text-[#0B3322] dark:text-[#EEFAF3] block mb-1">Subject</label>
            <input
              type="text"
              value={subject}
              onChange={e => setSubject(e.target.value)}
              className="w-full text-xs font-medium bg-[#F2F7F4] dark:bg-[#12281E] border border-[#D7E6DD] dark:border-[#1E4130] rounded-xl px-3 py-2 text-[#0B3322] dark:text-[#EEFAF3] focus:outline-none focus:border-[#075C3B]"
            />
          </div>

          <div>
            <label className="text-xs font-bold text-[#0B3322] dark:text-[#EEFAF3] block mb-1">Message / Issue Details</label>
            <textarea
              rows={3}
              value={msg}
              onChange={e => setMsg(e.target.value)}
              placeholder="E.g., Traffic delay on Bole road, or customer not answering..."
              className="w-full text-xs font-medium bg-[#F2F7F4] dark:bg-[#12281E] border border-[#D7E6DD] dark:border-[#1E4130] rounded-xl p-3 text-[#0B3322] dark:text-[#EEFAF3] placeholder-[#8EA89B] dark:placeholder-[#4E7361] focus:outline-none focus:border-[#075C3B]"
            />
          </div>

          {sendError && (
            <p className="text-xs font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 p-2 rounded-lg">
              {sendError}
            </p>
          )}

          {sent && (
            <p className="text-xs font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 p-2 rounded-lg text-center">
              Support ticket recorded! Operations team has been notified.
            </p>
          )}
        </div>

        <div className="p-4 border-t border-[#E3EDE6] dark:border-[#1E4130] flex gap-2 bg-slate-50 dark:bg-[#0A1812]">
          <button
            onClick={onClose}
            className="flex-1 py-2 rounded-xl border border-[#D5E2DA] dark:border-[#1E4130] text-xs font-bold text-[#375747] dark:text-[#88B8A0] hover:bg-white dark:hover:bg-[#12281E] transition-colors cursor-pointer"
          >
            Close
          </button>
          <button
            disabled={sending || !msg.trim()}
            onClick={handleSubmitSupport}
            className="flex-1 py-2 rounded-xl bg-[#075C3B] hover:bg-[#05462D] disabled:opacity-60 text-white text-xs font-bold transition-colors cursor-pointer flex items-center justify-center gap-1.5"
          >
            {sending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
            <span>{sending ? 'Sending...' : 'Submit Ticket'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Section 1: Primary Dashboard ──────────────────────────────

function DashboardSection({
  data,
  nearbyRequests,
  isVerified = true,
  workerCoords,
  hasLocationConsent = false,
  onAcceptNearbyRequest,
  onNavigateSection,
  onOpenRouteModal,
  onOpenVehicleModal,
  onOpenLocationModal,
}: {
  data: DashboardData | null;
  nearbyRequests: NearbyRequestItem[];
  isVerified?: boolean;
  workerCoords?: { latitude: number; longitude: number; heading?: number | null } | null;
  hasLocationConsent?: boolean;
  onAcceptNearbyRequest: (item: NearbyRequestItem) => void;
  onNavigateSection: (sec: NavKey) => void;
  onOpenRouteModal: () => void;
  onOpenVehicleModal: () => void;
  onOpenLocationModal: () => void;
}) {
  const { user } = useAuth();
  const workerFirstName = useMemo(() => {
    const rawName = user?.fullName || data?.worker?.fullName;
    if (rawName && rawName.trim()) {
      return rawName.trim().split(' ')[0];
    }
    if (user?.phone) return user.phone;
    return 'Courier';
  }, [data, user]);

  const metrics = data?.metrics;
  const activeJob = data?.activeJob;

  const mappedActivities = useMemo(() => {
    if (data?.todayJobs && data.todayJobs.length > 0) {
      return data.todayJobs.map(j => ({
        id: j.id,
        title: j.status === 'DELIVERED' ? 'Delivery completed' : `Delivery ${STATUS_LABELS[j.status] || j.status}`,
        subtitle: `${j.product || 'Produce Batch'}${j.dropoffAddress ? ` • ${j.dropoffAddress}` : ''}`,
        fee: j.deliveryFee ? `ETB ${j.deliveryFee}` : '',
        time: j.deliveredAt || j.acceptedAt
          ? new Date(j.deliveredAt || j.acceptedAt!).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
          : 'Today',
      }));
    }
    if (data?.recentActivity && data.recentActivity.length > 0) {
      return data.recentActivity.map(a => ({
        id: a.id,
        title: a.status === 'DELIVERED' ? 'Delivery completed' : `Delivery ${STATUS_LABELS[a.status] || a.status}`,
        subtitle: `${a.product || 'Produce Batch'}${a.dropoffAddress ? ` • ${a.dropoffAddress}` : ''}`,
        fee: a.deliveryFee ? `ETB ${a.deliveryFee}` : '',
        time: a.occurredAt
          ? new Date(a.occurredAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
          : 'Today',
      }));
    }
    return [];
  }, [data?.todayJobs, data?.recentActivity]);

  return (
    <div className="space-y-5">
      {/* ─── Hero Greeting Banner with Background Van Graphic ─── */}
      <div className="relative rounded-3xl overflow-hidden bg-gradient-to-r from-[#D7EFE2] via-[#E4F5EB] to-[#E9F6ED] dark:from-[#0E2E20] dark:via-[#133A29] dark:to-[#0F3123] border border-[#CCE8D7] dark:border-[#1B4B36] shadow-[0_4px_16px_rgba(10,40,25,0.04)] p-6 sm:p-7 flex items-center justify-between min-h-[140px]">
        <div className="relative z-10 max-w-lg">
          <h1 className="text-xl sm:text-2xl font-black text-[#0A3322] dark:text-[#EEFAF3] tracking-tight flex items-center gap-2">
            <span>Good day, {workerFirstName}!</span>
            <span className="text-2xl" role="img" aria-label="van">
              🚐
            </span>
          </h1>
          <p className="text-xs sm:text-sm text-[#38624E] dark:text-[#97C2AC] font-medium mt-1">
            Keep moving. Keep delivering. Ongoing orders await you.
          </p>

          {activeJob && (
            <div className="mt-3 inline-flex items-center gap-2 bg-[#075C3B] text-white px-3.5 py-1.5 rounded-xl text-xs font-bold shadow-xs">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
              <span>Active Job in Progress: {STATUS_LABELS[activeJob.status]}</span>
              <button
                onClick={() => onNavigateSection('active')}
                className="ml-1 underline text-emerald-200 hover:text-white cursor-pointer"
              >
                Resume &rarr;
              </button>
            </div>
          )}
        </div>

        <div className="hidden md:block absolute right-0 top-0 bottom-0 w-[48%] pointer-events-none select-none">
          <div className="absolute inset-0 bg-gradient-to-r from-[#D7EFE2] via-[#E4F5EB]/60 to-transparent dark:from-[#0E2E20] dark:via-[#133A29]/70 z-10" />
          <img
            src="/images/worker_banner_van.jpg"
            alt="Delivery van on rural scenic road"
            className="w-full h-full object-cover object-center"
          />
        </div>
      </div>

      {/* Verification Status Alert Banner */}
      {data?.profile?.verificationStatus && data.profile.verificationStatus !== 'VERIFIED' && (
        <div
          className={`p-4 sm:p-5 rounded-2xl border shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 ${data.profile.verificationStatus === 'PENDING'
            ? 'bg-amber-50/90 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200'
            : data.profile.verificationStatus === 'REJECTED'
              ? 'bg-rose-50/90 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-200'
              : 'bg-gray-100 dark:bg-gray-800 border-gray-200 text-gray-800'
            }`}
        >
          <div className="flex items-start sm:items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/80 dark:bg-black/20 flex items-center justify-center shrink-0">
              {data.profile.verificationStatus === 'PENDING' ? (
                <Clock className="w-5 h-5 text-amber-600 animate-pulse" />
              ) : (
                <ShieldAlert className="w-5 h-5 text-rose-600" />
              )}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-xs sm:text-sm">
                  {data.profile.verificationStatus === 'PENDING'
                    ? 'Commercial Fleet Verification Pending Administrator Review'
                    : 'Action Required: Fleet Compliance Corrections Needed'}
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase bg-amber-200/60 dark:bg-amber-900/60 text-amber-900 dark:text-amber-300">
                  {data.profile.verificationStatus}
                </span>
              </div>
              <p className="text-xs text-amber-800/90 dark:text-amber-300/80 mt-0.5">
                {data.profile.verificationStatus === 'PENDING'
                  ? 'Your courier application is awaiting administrator approval. Order offers, broadcast requests, and dispatch eligibility will activate once verified.'
                  : (data.profile as any).verificationNote ||
                  'Your application requires additional vehicle or driver information. Review administrator remarks and resubmit.'}
              </p>
            </div>
          </div>

          <Link
            href="/dashboard/worker/verification-status"
            className="px-4 py-2 rounded-xl text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white transition-colors shrink-0 shadow-xs"
          >
            View Verification Status
          </Link>
        </div>
      )}

      {/* GPS Dispatch Readiness Banner: Always check location so system can match nearest deliveries */}
      {(!hasLocationConsent || !workerCoords) && (
        <div className="p-4 sm:p-5 rounded-2xl border border-[#CBE0D4] dark:border-[#1E4130] bg-white dark:bg-[#0D2118] shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#E7F7ED] dark:bg-[#163828] flex items-center justify-center shrink-0">
              <Compass className="w-5 h-5 text-[#075C3B] dark:text-[#10B981]" />
            </div>
            <div>
              <h3 className="font-bold text-xs sm:text-sm text-[#0B3322] dark:text-[#EEFAF3]">
                {hasLocationConsent
                  ? 'Live GPS Signal Not Active'
                  : 'Enable Location for Nearest Delivery Offers'}
              </h3>
              <p className="text-xs text-[#4D6E5D] dark:text-[#86A798] mt-0.5">
                {hasLocationConsent
                  ? 'Allow browser location access so dispatch can verify your live distance to nearby farms.'
                  : 'Share your GPS location so AgriMarket can detect when you are the closest rider to new pickup orders.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenLocationModal}
            className="px-4 py-2 rounded-full bg-[#075C3B] hover:bg-[#05462D] dark:bg-[#10B981] dark:hover:bg-[#059669] text-white dark:text-[#042117] text-xs font-extrabold flex items-center gap-1.5 shrink-0 shadow-xs cursor-pointer transition-colors"
          >
            <Navigation className="w-3.5 h-3.5" />
            <span>Enable Location</span>
          </button>
        </div>
      )}

      {/* ─── 4 Metric Cards (Row of 4) ─── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <DashboardMetricCard
          icon={<Package className="w-5 h-5" />}
          label="Available Orders"
          value={metrics?.availableOrders ?? 0}
          sub="broadcasted"
          iconBg="bg-[#E7F7ED]"
          iconColor="text-[#075C3B]"
        />
        <DashboardMetricCard
          icon={<Truck className="w-5 h-5" />}
          label="Today's Deliveries"
          value={metrics?.todayDeliveries ?? 0}
          sub={`${metrics?.completedToday ?? 0} completed`}
          iconBg="bg-[#E7F7ED]"
          iconColor="text-[#075C3B]"
        />
        <DashboardMetricCard
          icon={<DollarSign className="w-5 h-5" />}
          label="Today's Earnings"
          value={formatCurrency(metrics?.todayEarnings ?? 0)}
          badge={metrics?.todayEarnings ? 'Live' : '0 today'}
          iconBg="bg-[#E7F7ED]"
          iconColor="text-[#075C3B]"
        />
        <DashboardMetricCard
          icon={<Star className="w-5 h-5" />}
          label="Rating"
          value={metrics?.ratingCount ? (metrics.rating ?? 0).toFixed(1) : '—'}
          sub={metrics?.ratingCount ? `(${metrics.ratingCount})` : '(No ratings yet)'}
          iconBg="bg-[#E7F7ED]"
          iconColor="text-[#075C3B]"
        />
      </div>

      {/* ─── Main Two-Column Grid ─── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-7 space-y-5">
          <NearbyDeliveryRequestsCard
            requests={nearbyRequests}
            isVerified={isVerified}
            onAccept={onAcceptNearbyRequest}
            onViewAll={() => onNavigateSection('offers')}
          />
          <RecentActivityCard activities={mappedActivities} onViewAll={() => onNavigateSection('deliveries')} />
        </div>

        <div className="lg:col-span-5 space-y-5">
          <RouteCardVisual
            deliveriesCount={activeJob ? 1 : nearbyRequests.length}
            distanceKm={
              activeJob
                ? activeJob.estimatedDistanceKm != null
                  ? `${Number(activeJob.estimatedDistanceKm).toFixed(1)} km`
                  : 'Distance pending'
                : nearbyRequests.length > 0
                  ? `${nearbyRequests.length} nearby`
                  : '0 km'
            }
            activeJob={activeJob}
            workerCoords={
              workerCoords ||
              (data?.profile?.lastLatitude && data?.profile?.lastLongitude
                ? { latitude: data.profile.lastLatitude, longitude: data.profile.lastLongitude }
                : null)
            }
            onOpenRouteModal={onOpenRouteModal}
          />
          {workerCoords && (
            <div className="bg-white dark:bg-[#0D2118] rounded-2xl border border-[#E3EDE6] dark:border-[#1E4130] p-3.5 shadow-xs">
              <LocationStatusIndicator
                freshness="LIVE"
                accuracyMeters={workerCoords && 'accuracy' in workerCoords ? (workerCoords as any).accuracy : null}
                showBackgroundCaveat
              />
            </div>
          )}
          <VehicleCard
            vehicleType={data?.profile?.vehicleType || 'Not configured'}
            capacityKg={data?.profile?.vehicleCapacityKg || 0}
            plate={data?.profile?.vehiclePlate || 'Unassigned'}
            onEdit={onOpenVehicleModal}
          />
        </div>
      </div>

      {/* Delivery Reputation & Verified Customer Feedback */}
      <div className="bg-white dark:bg-[#0D2118] rounded-2xl border border-[#E3EDE6] dark:border-[#1E4130] p-5 shadow-xs space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[#142E24] dark:text-white">
              Customer Delivery Ratings &amp; Reviews
            </h2>
            <p className="text-xs text-[#618173] dark:text-[#86ABA0]">
              Calculated solely from completed deliveries rated by verified buyers.
            </p>
          </div>
          {data?.worker?.id && (
            <Link
              href={`/workers/${encodeURIComponent(data.worker.id)}`}
              className="inline-flex items-center gap-1 text-xs font-bold text-[#075C3B] dark:text-[#34D399] hover:underline"
            >
              View Public Reputation →
            </Link>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
          <RatingSummary
            summary={data?.ratingSummary}
            averageRating={metrics?.averageRating ?? metrics?.rating}
            totalReviews={metrics?.ratingCount ?? 0}
          />
          <RatingDistribution
            distribution={
              data?.ratingSummary?.distribution ||
              metrics?.ratingDistribution || { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 }
            }
            totalReviews={data?.ratingSummary?.totalReviews ?? metrics?.ratingCount ?? 0}
          />
        </div>

        {data?.recentReviews && data.recentReviews.length > 0 && (
          <RatingReviewList
            reviews={data.recentReviews.slice(0, 3).map((r) => ({
              ...r,
              orderId: null,
              targetUserId: data.worker.id,
              targetRole: 'DELIVERY_WORKER' as const,
              reply: null,
              repliedAt: null,
              isVerified: true,
              updatedAt: r.createdAt,
              productName: null,
            }))}
          />
        )}
      </div>
    </div>
  );
}

// ─── Section 2: Delivery Requests (Offers) ─────────────────────

function OffersSection({
  isVerified = true,
  searchQuery = '',
  onAcceptSuccess,
}: {
  isVerified?: boolean;
  searchQuery?: string;
  onAcceptSuccess: (jobId: string) => void;
}) {
  const [offers, setOffers] = useState<DeliveryOffer[]>([]);
  const [corridorBatches, setCorridorBatches] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actingOfferId, setActingOfferId] = useState<string | null>(null);
  const [acceptingBatchId, setAcceptingBatchId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [offersRes, corridorRes] = await Promise.all([
        workerApi.offers(),
        workerApi.corridorBatches().catch(() => ({ data: [] })),
      ]);
      setOffers(offersRes.data || []);
      setCorridorBatches(corridorRes.data || []);
    } catch (err: any) {
      setOffers([]);
      setCorridorBatches([]);
      setLoadError(err?.message || 'Unable to load available delivery requests.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleAccept = async (offer: DeliveryOffer) => {
    if (!isVerified) {
      setLoadError('Order Acceptance Locked: Your delivery courier account is pending administrator verification. You cannot accept delivery orders until approved.');
      return;
    }
    setActingOfferId(offer.offerId);
    setLoadError(null);
    try {
      const res = await workerApi.acceptOffer(offer.offerId);
      onAcceptSuccess(res?.data?.jobId || offer.jobId);
    } catch (err: any) {
      setLoadError(err?.message || 'Failed to accept offer. It may have expired or been assigned to another driver.');
      loadData();
    } finally {
      setActingOfferId(null);
    }
  };

  const handleAcceptCorridorBatch = async (batch: any) => {
    if (!isVerified) {
      setLoadError('Order Acceptance Locked: Your delivery courier account is pending administrator verification.');
      return;
    }
    setAcceptingBatchId(batch.corridorId);
    setLoadError(null);
    try {
      const res = await workerApi.acceptCorridorBatch(batch.jobIds);
      const targetJobId = res?.data?.jobIds?.[0] || res?.jobIds?.[0] || batch.jobIds[0];
      onAcceptSuccess(targetJobId);
    } catch (err: any) {
      setLoadError(err?.message || 'Failed to accept corridor batch.');
      loadData();
    } finally {
      setAcceptingBatchId(null);
    }
  };

  const handleReject = async (offer: DeliveryOffer) => {
    setActingOfferId(offer.offerId);
    setLoadError(null);
    try {
      await workerApi.rejectOffer(offer.offerId, 'Worker declined');
      setOffers(prev => prev.filter(o => o.offerId !== offer.offerId));
    } catch (err: any) {
      setLoadError(err?.message || 'Failed to decline offer.');
    } finally {
      setActingOfferId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-black text-[#0B3322] dark:text-[#EEFAF3]">Available Delivery Requests</h2>
          <p className="text-xs text-[#517663] dark:text-[#88B8A0]">
            Atomic time-limited delivery offers broadcasted near your location matching your cargo capacity.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={loadData}
            className="p-2 rounded-xl bg-white dark:bg-[#0D2118] border border-[#D7E6DD] dark:border-[#1E4130] text-[#075C3B] dark:text-[#34D399] hover:bg-[#EBF6EE] dark:hover:bg-[#163828] transition-colors cursor-pointer"
            title="Refresh Offers"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {loadError && (
        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 flex items-center justify-between gap-3 text-xs text-rose-700 dark:text-rose-300">
          <span className="font-semibold">{loadError}</span>
          <button
            onClick={loadData}
            className="px-3 py-1 rounded-lg bg-rose-600 text-white font-bold hover:bg-rose-700 cursor-pointer shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* ─── DYNAMIC FARM CORRIDOR BATCHES (MULTI-STOP ROUTE BUNDLES) ──── */}
      {corridorBatches.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-emerald-100 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-700/60 flex items-center justify-center text-emerald-700 dark:text-emerald-300">
                <Layers className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-[#0B3322] dark:text-[#EEFAF3] flex items-center gap-2">
                  <span>Farm Corridor Batches (Dynamic Multi-Stop)</span>
                  <span className="text-[10px] uppercase tracking-wider font-extrabold px-2 py-0.5 rounded-full bg-emerald-600 text-white">
                    Optimized
                  </span>
                </h3>
                <p className="text-[11px] text-[#517663] dark:text-[#88B8A0]">
                  Nearby smallholder farm pickups grouped into single high-payout corridor runs.
                </p>
              </div>
            </div>
            <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
              {corridorBatches.length} Corridor Bundle{corridorBatches.length > 1 ? 's' : ''} available
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {corridorBatches.map(batch => {
              const isAccepting = acceptingBatchId === batch.corridorId;
              return (
                <div
                  key={batch.corridorId}
                  className="bg-gradient-to-br from-emerald-50/40 via-white to-white dark:from-[#0E261D]/60 dark:via-[#0D2118] dark:to-[#0A1A12] rounded-2xl border-2 border-emerald-500/30 dark:border-emerald-500/20 p-5 shadow-sm space-y-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                        {batch.originRegion} → {batch.destinationZone}
                      </span>
                      <h4 className="text-sm font-black text-[#0B3322] dark:text-[#EEFAF3]">
                        {batch.corridorName}
                      </h4>
                    </div>
                    <div className="text-right">
                      <span className="text-base font-black text-emerald-700 dark:text-emerald-400">
                        ETB {batch.combinedCourierPayout}
                      </span>
                      <span className="block text-[10px] font-bold text-amber-600 dark:text-amber-400">
                        +ETB {batch.corridorBonus} Corridor Bonus
                      </span>
                    </div>
                  </div>

                  {/* Route Efficiency Metrics */}
                  <div className="grid grid-cols-4 gap-2 text-center p-2.5 rounded-xl bg-white/80 dark:bg-black/20 border border-emerald-100 dark:border-emerald-900/40 text-[11px]">
                    <div>
                      <span className="block text-gray-400 text-[10px]">Stops</span>
                      <span className="font-bold text-[#0B3322] dark:text-[#EEFAF3]">{batch.totalStops} (Multi)</span>
                    </div>
                    <div>
                      <span className="block text-gray-400 text-[10px]">Weight</span>
                      <span className="font-bold text-[#0B3322] dark:text-[#EEFAF3]">{batch.totalCargoWeightKg} kg</span>
                    </div>
                    <div>
                      <span className="block text-gray-400 text-[10px]">Saved</span>
                      <span className="font-bold text-emerald-600">-{batch.distanceSavedKm} km</span>
                    </div>
                    <div>
                      <span className="block text-gray-400 text-[10px]">CO₂ Cut</span>
                      <span className="font-bold text-emerald-600">-{batch.carbonReductionKg} kg</span>
                    </div>
                  </div>

                  {/* Multi-Stop Sequence Timeline */}
                  <div className="space-y-1.5 pt-1">
                    <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">
                      Sequenced Multi-Stop Route:
                    </span>
                    <div className="space-y-1 text-xs">
                      {batch.stops.map((stop: any) => (
                        <div
                          key={stop.stopSequence}
                          className="flex items-center gap-2 p-1.5 rounded-lg bg-gray-50 dark:bg-white/5 border border-gray-100 dark:border-white/5"
                        >
                          <span
                            className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold text-white shrink-0 ${stop.stopType === 'PICKUP' ? 'bg-[#075C3B]' : 'bg-blue-600'
                              }`}
                          >
                            {stop.stopSequence}
                          </span>
                          <span
                            className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${stop.stopType === 'PICKUP'
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                              : 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300'
                              }`}
                          >
                            {stop.stopType}
                          </span>
                          <span className="text-gray-700 dark:text-gray-300 truncate font-medium text-[11px] flex-1">
                            {stop.contactName ? `${stop.contactName} · ` : ''}{stop.address}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <button
                    onClick={() => handleAcceptCorridorBatch(batch)}
                    disabled={isAccepting}
                    className="w-full py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-[#075C3B] hover:from-emerald-700 hover:to-[#05462D] text-white text-xs font-bold transition-all shadow-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    {isAccepting ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Assigning Corridor Route...</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Accept Corridor Bundle ({batch.jobs.length} Orders · ETB {batch.combinedCourierPayout})</span>
                      </>
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {(() => {
        const needle = searchQuery.trim().toLowerCase();
        const visibleOffers = needle
          ? offers.filter((o) =>
              `${o.product} ${o.pickupAddress || ''} ${o.dropoffAddress || ''}`.toLowerCase().includes(needle)
            )
          : offers;
        return loading ? (
        <div className="py-16 text-center">
          <Loader2 className="w-7 h-7 text-[#075C3B] dark:text-[#34D399] animate-spin mx-auto mb-2" />
          <p className="text-xs text-[#517663] dark:text-[#88B8A0]">Scanning nearby farm hubs for delivery offers...</p>
        </div>
      ) : visibleOffers.length === 0 ? (
        <div className="bg-white dark:bg-[#0D2118] rounded-2xl border border-[#E3EDE6] dark:border-[#1E4130] p-12 text-center">
          <Package className="w-12 h-12 text-[#7B998A] dark:text-[#5B806E] mx-auto mb-3 opacity-60" />
          <h3 className="text-sm font-bold text-[#0B3322] dark:text-[#EEFAF3]">
            {needle ? 'No Matching Offers Found' : 'No Available Requests Right Now'}
          </h3>
          <p className="text-xs text-[#6B8B7B] dark:text-[#88B8A0] mt-1 max-w-sm mx-auto">
            {needle
              ? `No delivery offers match "${searchQuery.trim()}". Try clearing the header search filter.`
              : <>Make sure your availability is set to <strong>Online</strong> and your location is shared to receive live nearby dispatch offers.</>}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {visibleOffers.map(offer => {
            const isActing = actingOfferId === offer.offerId;
            return (
              <div
                key={offer.offerId}
                className="bg-white dark:bg-[#0D2118] rounded-2xl border border-[#E3EDE6] dark:border-[#1E4130] p-5 shadow-sm hover:shadow-md transition-shadow flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center gap-3">
                    <div className="relative w-12 h-12 rounded-full overflow-hidden shrink-0 border border-[#E3EDE6] dark:border-[#1E4130] bg-slate-100 dark:bg-slate-800 flex items-center justify-center">
                      {offer.productImage ? (
                        <img
                          src={offer.productImage}
                          alt={offer.product}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Package className="w-5 h-5 text-[#075C3B]/55 dark:text-[#34D399]/65" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <h4 className="text-sm font-bold text-[#0B3322] dark:text-[#EEFAF3] truncate">{offer.product}</h4>
                      <p className="text-xs text-[#6B8B7B] dark:text-[#88B8A0]">
                        {offer.quantityKg} kg &bull; Delivery Fee:{' '}
                        <span className="text-[#075C3B] dark:text-[#34D399] font-bold">ETB {offer.deliveryFee}</span>
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 space-y-2 text-xs">
                    <div className="flex items-start gap-2 text-[#517663] dark:text-[#97C2AC]">
                      <MapPin className="w-3.5 h-3.5 text-[#075C3B] dark:text-[#34D399] shrink-0 mt-0.5" />
                      <span className="truncate">Pickup: {offer.pickupAddress || 'Farm Cooperative Depot'}</span>
                    </div>
                    <div className="flex items-start gap-2 text-[#517663] dark:text-[#97C2AC]">
                      <Navigation className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                      <span className="truncate">Dropoff: {offer.dropoffAddress || 'Customer Destination'}</span>
                    </div>
                  </div>

                  <div className="mt-3 flex items-center justify-between text-[11px] font-semibold text-[#6B8B7B] dark:text-[#88B8A0] bg-[#F4F9F6] dark:bg-[#12281E] p-2 rounded-xl">
                    <span>
                      {offer.routeDistKm != null
                        ? `Route: ~${offer.routeDistKm} km`
                        : offer.distanceKm != null
                        ? `Pickup: ~${offer.distanceKm} km`
                        : 'Distance pending GPS'}
                    </span>
                    <span className="uppercase text-[#075C3B] dark:text-[#34D399]">{offer.paymentMethod?.replace('_', ' ')}</span>
                  </div>
                </div>

                <div className="mt-5 pt-3 border-t border-[#EDF5F0] dark:border-[#1E4130] flex items-center justify-between gap-2">
                  <span className="text-[11px] text-[#B45309] dark:text-[#FBBF24] font-bold flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5" />
                    {Math.max(1, Math.round(offer.secondsLeft / 60))}m left
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => handleReject(offer)}
                      disabled={isActing}
                      className="px-3 py-1.5 rounded-xl border border-rose-300 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 text-xs font-bold hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      Decline
                    </button>
                    <button
                      onClick={() => handleAccept(offer)}
                      disabled={isActing}
                      className={`px-4 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5 disabled:opacity-50 ${!isVerified
                        ? 'bg-amber-100 hover:bg-amber-200 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-800'
                        : 'bg-[#075C3B] hover:bg-[#05462D] text-white'
                        }`}
                      title={!isVerified ? 'Courier verification required to accept orders' : 'Accept order'}
                    >
                      {isActing && <Loader2 className="w-3 h-3 animate-spin" />}
                      {!isVerified && <Lock className="w-3 h-3 text-amber-700 dark:text-amber-400" />}
                      <span>{!isVerified ? 'Accept (Locked)' : 'Accept'}</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      );
      })()}
    </div>
  );
}

// ─── Section 4: My Deliveries (History) ─────────────────────────

function DeliveriesSection({
  searchQuery = '',
  onSelectActive,
}: {
  searchQuery?: string;
  onSelectActive: () => void;
}) {
  const [jobs, setJobs] = useState<DeliveryJob[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<string>('ALL');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalJobs, setTotalJobs] = useState(0);
  const PAGE_SIZE = 15;

  const loadDeliveries = useCallback(async () => {
    setLoading(true);
    try {
      const res = await workerApi.deliveries({
        status: filter === 'ALL' ? undefined : filter,
        page,
        limit: PAGE_SIZE,
      });
      setJobs(res?.data?.jobs || []);
      const total = Number(res?.data?.total ?? res?.data?.jobs?.length ?? 0);
      setTotalJobs(total);
      setTotalPages(Math.max(1, Math.ceil(total / PAGE_SIZE)));
    } catch {
      setJobs([]);
      setTotalJobs(0);
      setTotalPages(1);
    } finally {
      setLoading(false);
    }
  }, [filter, page]);

  useEffect(() => {
    loadDeliveries();
  }, [loadDeliveries]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-black text-[#0B3322] dark:text-[#EEFAF3]">My Deliveries</h2>
          <p className="text-xs text-[#517663] dark:text-[#88B8A0]">
            Complete audit trail of all assigned jobs, in-transit routes, and verified deliveries.
          </p>
        </div>

        <div className="flex items-center gap-1.5 bg-[#EBF5EF] dark:bg-[#12281E] p-1 rounded-xl text-xs font-bold">
          {['ALL', 'EN_ROUTE', 'DELIVERED', 'FAILED'].map(f => (
            <button
              key={f}
              onClick={() => {
                setPage(1);
                setFilter(f);
              }}
              className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer ${filter === f
                ? 'bg-[#075C3B] text-white'
                : 'text-[#47705B] dark:text-[#88B8A0] hover:text-[#075C3B]'
                }`}
            >
              {f === 'ALL' ? 'All' : f === 'EN_ROUTE' ? 'In Transit' : f === 'DELIVERED' ? 'Delivered' : 'Exceptions'}
            </button>
          ))}
        </div>
      </div>

      {(() => {
        const needle = searchQuery.trim().toLowerCase();
        const visibleJobs = needle
          ? jobs.filter((j) =>
              `${j.product} ${j.orderId} ${j.dropoffAddress || ''}`.toLowerCase().includes(needle)
            )
          : jobs;
        return loading ? (
        <div className="py-16 text-center">
          <Loader2 className="w-7 h-7 text-[#075C3B] dark:text-[#34D399] animate-spin mx-auto mb-2" />
          <p className="text-xs text-[#517663] dark:text-[#88B8A0]">Loading delivery records...</p>
        </div>
      ) : visibleJobs.length === 0 ? (
        <div className="bg-white dark:bg-[#0D2118] rounded-2xl border border-[#E3EDE6] dark:border-[#1E4130] p-12 text-center">
          <Truck className="w-12 h-12 text-[#7B998A] dark:text-[#5B806E] mx-auto mb-3 opacity-60" />
          <h3 className="text-sm font-bold text-[#0B3322] dark:text-[#EEFAF3]">No Deliveries Found</h3>
          <p className="text-xs text-[#6B8B7B] dark:text-[#88B8A0] mt-1">
            {needle
              ? `No deliveries match "${searchQuery.trim()}".`
              : filter === 'ALL' ? 'No delivery jobs assigned yet.' : `No jobs with status ${filter}.`}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {visibleJobs.map(job => {
            const isOngoing = ['ASSIGNED', 'HEADING_TO_PICKUP', 'PICKED_UP', 'EN_ROUTE'].includes(job.status);
            return (
              <div
                key={job.id}
                className="bg-white dark:bg-[#0D2118] rounded-2xl border border-[#E3EDE6] dark:border-[#1E4130] p-4 sm:p-5 shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="relative w-12 h-12 rounded-full overflow-hidden shrink-0 border border-[#E3EDE6] dark:border-[#1E4130] bg-slate-100 dark:bg-slate-800 flex items-center justify-center">
                    {job.productImage ? (
                      <img
                        src={job.productImage}
                        alt={job.product}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Package className="w-5 h-5 text-[#075C3B]/55 dark:text-[#34D399]/65" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h4 className="text-sm font-bold text-[#0B3322] dark:text-[#EEFAF3] truncate">{job.product}</h4>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${job.status === 'DELIVERED'
                          ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                          : isOngoing
                            ? 'bg-blue-100 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300'
                            : 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300'
                          }`}
                      >
                        {STATUS_LABELS[job.status] || job.status}
                      </span>
                    </div>
                    <p className="text-xs text-[#6B8B7B] dark:text-[#88B8A0] mt-0.5 truncate">
                      To: {job.dropoffAddress || 'Customer Destination'} &bull; Fee:{' '}
                      <span className="text-[#0B3322] dark:text-[#EEFAF3] font-bold">ETB {job.deliveryFee}</span>
                    </p>
                    <p className="text-[11px] text-[#8EA89B] dark:text-[#6E9581] mt-0.5">
                      Order: {job.orderId.slice(0, 10)} &bull; {new Date(job.createdAt).toLocaleDateString()}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
                  {isOngoing ? (
                    <button
                      onClick={onSelectActive}
                      className="px-4 py-2 rounded-xl bg-[#075C3B] hover:bg-[#05462D] text-white text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5"
                    >
                      <Navigation className="w-3.5 h-3.5" />
                      <span>Resume Active Delivery</span>
                    </button>
                  ) : job.status === 'DELIVERED' ? (
                    <span className="text-xs text-[#088647] dark:text-[#34D399] font-bold flex items-center gap-1">
                      <CheckCircle2 className="w-4 h-4" />
                      Delivered
                    </span>
                  ) : (
                    <span className="text-xs text-rose-600 dark:text-rose-400 font-bold flex items-center gap-1">
                      <AlertTriangle className="w-4 h-4" />
                      Failed / Cancelled
                    </span>
                  )}
                </div>
              </div>
            );
          })}
          <div className="bg-white dark:bg-[#0D2118] rounded-2xl border border-[#E3EDE6] dark:border-[#1E4130] overflow-hidden">
            <PaginationBar
              page={page}
              totalPages={totalPages}
              totalItems={totalJobs}
              pageSize={PAGE_SIZE}
              loading={loading}
              itemLabel="deliveries"
              onPageChange={setPage}
            />
          </div>
        </div>
      );
      })()}
    </div>
  );
}

// ─── Section 5: Earnings & COD Remittance ──────────────────────

function EarningsSection() {
  const [period, setPeriod] = useState<'today' | 'week' | 'month'>('today');
  const [earnings, setEarnings] = useState<any>(null);
  const [recPage, setRecPage] = useState(1);
  const REC_PER_PAGE = 10;
  const [reconciliations, setReconciliations] = useState<any[]>([]);
  const [pendingCodTotal, setPendingCodTotal] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [earningsError, setEarningsError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setEarningsError(null);
    try {
      const [earnRes, recRes] = await Promise.all([
        workerApi.earnings(period),
        workerApi.reconciliations(),
      ]);
      setEarnings(earnRes?.data || null);
      setReconciliations(recRes?.data?.records || []);
      setPendingCodTotal(recRes?.data?.pendingTotal || 0);
    } catch (err: any) {
      setEarnings(null);
      setReconciliations([]);
      setPendingCodTotal(0);
      setEarningsError(err?.message || 'Unable to load earnings and COD reconciliation ledger.');
    } finally {
      setLoading(false);
    }
  }, [period]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const pendingCodRecords = reconciliations.filter(r => r.status === 'PENDING');

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-black text-[#0B3322] dark:text-[#EEFAF3]">Earnings & Cash Reconciliation</h2>
          <p className="text-xs text-[#517663] dark:text-[#88B8A0]">
            Track delivery commissions, Cash on Delivery (COD) custody, and telebirr/bank remittances.
          </p>
        </div>
        <div className="flex bg-[#EBF5EF] dark:bg-[#12281E] p-1 rounded-xl text-xs font-bold text-[#075C3B] dark:text-[#34D399]">
          {(['today', 'week', 'month'] as const).map(p => (
            <button
              key={p}
              onClick={() => setPeriod(p)}
              className={`px-3 py-1.5 rounded-lg capitalize cursor-pointer transition-colors ${period === p
                ? 'bg-[#075C3B] text-white'
                : 'text-[#47705B] dark:text-[#88B8A0] hover:text-[#075C3B]'
                }`}
            >
              {p}
            </button>
          ))}
        </div>
      </div>

      {earningsError && (
        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 flex items-center justify-between gap-3 text-xs text-rose-700 dark:text-rose-300">
          <span className="font-semibold">{earningsError}</span>
          <button
            onClick={loadData}
            className="px-3 py-1 rounded-lg bg-rose-600 text-white font-bold hover:bg-rose-700 cursor-pointer shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* 3 Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-[#0D2118] rounded-2xl border border-[#E3EDE6] dark:border-[#1E4130] p-5 shadow-xs">
          <p className="text-xs text-[#6B8B7B] dark:text-[#88B8A0] font-medium">Net Delivery Payout</p>
          <p className="text-2xl font-black text-[#0B3322] dark:text-[#EEFAF3] mt-1">
            {loading ? '...' : earningsError ? '—' : formatCurrency(earnings?.totalEarnings ?? 0)}
          </p>
          <p className="text-[11px] text-[#088647] dark:text-[#34D399] font-bold mt-1">Worker commission earned</p>
        </div>
        <div className="bg-white dark:bg-[#0D2118] rounded-2xl border border-[#E3EDE6] dark:border-[#1E4130] p-5 shadow-xs">
          <p className="text-xs text-[#6B8B7B] dark:text-[#88B8A0] font-medium">Completed Deliveries</p>
          <p className="text-2xl font-black text-[#0B3322] dark:text-[#EEFAF3] mt-1">
            {loading ? '...' : earningsError ? '—' : `${earnings?.deliveryCount ?? 0} Deliveries`}
          </p>
          <p className="text-[11px] text-[#6B8B7B] dark:text-[#88B8A0] mt-1">100% verified proof of delivery</p>
        </div>
        <div className="bg-white dark:bg-[#0D2118] rounded-2xl border border-[#E3EDE6] dark:border-[#1E4130] p-5 shadow-xs">
          <p className="text-xs text-[#6B8B7B] dark:text-[#88B8A0] font-medium">Cash on Delivery (COD) Held</p>
          <p className="text-2xl font-black text-[#B45309] dark:text-[#F59E0B] mt-1">
            {formatCurrency(pendingCodTotal)}
          </p>
          <p className="text-[11px] text-[#6B8B7B] dark:text-[#88B8A0] mt-1">
            {pendingCodRecords.length} pending remittances
          </p>
        </div>
      </div>

      {/* COD Remittance Action Banner */}
      {pendingCodTotal > 0 && (
        <div className="bg-gradient-to-r from-amber-50 to-orange-50 dark:from-amber-950/30 dark:to-orange-950/30 border border-amber-200 dark:border-amber-900/50 rounded-2xl p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-900/50 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
              <Receipt className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-[#0B3322] dark:text-[#EEFAF3]">
                Pending Cash on Delivery Custody: {formatCurrency(pendingCodTotal)}
              </h4>
              <p className="text-xs text-[#6B8B7B] dark:text-[#88B8A0] mt-0.5">
                Marketplace financial integrity requires depositing collected cash within 24 hours via Telebirr or CBE Birr.
              </p>
            </div>
          </div>
          <button
            onClick={() => setModalOpen(true)}
            className="px-4 py-2.5 rounded-xl bg-[#075C3B] hover:bg-[#05462D] text-white text-xs font-bold transition-colors cursor-pointer shrink-0 shadow-xs"
          >
            Remit Cash on Delivery
          </button>
        </div>
      )}

      {/* Cash Reconciliations Audit Table */}
      <div className="bg-white dark:bg-[#0D2118] rounded-2xl border border-[#E3EDE6] dark:border-[#1E4130] p-5 shadow-xs space-y-4">
        <h3 className="text-sm font-bold text-[#0B3322] dark:text-[#EEFAF3]">Cash Reconciliation Audit Log</h3>
        {reconciliations.length === 0 ? (
          <p className="text-xs text-[#6B8B7B] dark:text-[#88B8A0] py-4 text-center">
            No COD cash collection records logged.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-[#EDF5F0] dark:border-[#1A3326] text-[#6B8B7B] dark:text-[#88B8A0]">
                  <th className="py-2.5 font-bold">Record ID</th>
                  <th className="py-2.5 font-bold">Amount</th>
                  <th className="py-2.5 font-bold">Status</th>
                  <th className="py-2.5 font-bold">Date Collected</th>
                  <th className="py-2.5 font-bold">Audit Memo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EDF5F0] dark:divide-[#1A3326]">
                {reconciliations.slice((recPage - 1) * REC_PER_PAGE, recPage * REC_PER_PAGE).map(r => (
                  <tr key={r.id} className="text-[#0B3322] dark:text-[#EEFAF3]">
                    <td className="py-3 font-mono text-[11px]">{r.id.slice(0, 10)}</td>
                    <td className="py-3 font-bold text-[#075C3B] dark:text-[#34D399]">ETB {r.amount}</td>
                    <td className="py-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${(r.status === 'VERIFIED' || r.status === 'APPROVED')
                          ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                          : r.status === 'SUBMITTED'
                            ? 'bg-blue-100 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300'
                            : 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                          }`}
                      >
                        {r.status}
                      </span>
                    </td>
                    <td className="py-3 text-[#6B8B7B] dark:text-[#88B8A0]">
                      {new Date(r.createdAt).toLocaleDateString()}
                    </td>
                    <td className="py-3 text-[#6B8B7B] dark:text-[#88B8A0] max-w-xs truncate">
                      {r.notes || 'Awaiting remittance'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <PaginationBar
              page={recPage}
              totalPages={Math.max(1, Math.ceil(reconciliations.length / REC_PER_PAGE))}
              totalItems={reconciliations.length}
              pageSize={REC_PER_PAGE}
              loading={loading}
              itemLabel="reconciliations"
              onPageChange={setRecPage}
            />
          </div>
        )}
      </div>

      <CodReconciliationModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        pendingRecords={pendingCodRecords}
        onRemitted={() => {
          setModalOpen(false);
          loadData();
        }}
      />
    </div>
  );
}

// ─── Section 6: Availability & GPS ─────────────────────────────

function VehicleSection({
  data,
  onOpenVehicleModal,
  onLocationUpdated,
  onAvailabilityChanged,
}: {
  data: DashboardData | null;
  onOpenVehicleModal: () => void;
  onLocationUpdated?: () => void;
  onAvailabilityChanged?: (online: boolean) => void;
}) {
  const [online, setOnline] = useState(data?.profile?.availability === 'ONLINE');
  const [updating, setUpdating] = useState(false);
  const [availabilityError, setAvailabilityError] = useState<string | null>(null);

  useEffect(() => {
    if (data?.profile?.availability) {
      setOnline(data.profile.availability === 'ONLINE');
    }
  }, [data?.profile?.availability]);

  const toggleAvailability = async () => {
    const next = !online;
    setUpdating(true);
    setAvailabilityError(null);
    try {
      await workerApi.updateProfile({ availability: next ? 'ONLINE' : 'OFFLINE' });
      setOnline(next);
      onAvailabilityChanged?.(next);
    } catch (err: any) {
      setAvailabilityError(err?.message || 'Failed to update availability.');
    } finally {
      setUpdating(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-black text-[#0B3322] dark:text-[#EEFAF3]">Availability & Location Tracking</h2>
        <p className="text-xs text-[#517663] dark:text-[#88B8A0]">
          Manage broadcast eligibility, cargo specifications, and consent-based browser GPS sharing.
        </p>
      </div>

      {availabilityError && (
        <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-semibold">
          {availabilityError}
        </div>
      )}

      <div className="bg-white dark:bg-[#0D2118] rounded-2xl border border-[#E3EDE6] dark:border-[#1E4130] p-5 shadow-xs flex items-center justify-between">
        <div>
          <h4 className="text-sm font-bold text-[#0B3322] dark:text-[#EEFAF3]">Order Dispatch Availability</h4>
          <p className="text-xs text-[#6B8B7B] dark:text-[#88B8A0] mt-0.5">
            When online, our dispatch algorithm broadcasts nearby matching agricultural orders to your app.
          </p>
        </div>
        <button
          onClick={toggleAvailability}
          disabled={updating}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer flex items-center gap-2 ${online ? 'bg-[#075C3B] text-white' : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300'
            }`}
        >
          {updating ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <span className={`w-2 h-2 rounded-full ${online ? 'bg-emerald-300' : 'bg-slate-400'}`} />
          )}
          <span>{online ? 'Online & Available' : 'Offline'}</span>
        </button>
      </div>

      <div className="bg-white dark:bg-[#0D2118] rounded-2xl border border-[#E3EDE6] dark:border-[#1E4130] p-5 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <h4 className="text-sm font-bold text-[#0B3322] dark:text-[#EEFAF3]">Registered Cargo Vehicle</h4>
          <button
            onClick={onOpenVehicleModal}
            className="text-xs font-bold text-[#075C3B] dark:text-[#34D399] hover:underline cursor-pointer"
          >
            Edit
          </button>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
          <div className="bg-[#F7FAF8] dark:bg-[#12281E] p-3 rounded-xl border border-[#E8F0EB] dark:border-[#1E4130]">
            <p className="text-[#6B8B7B] dark:text-[#88B8A0]">Vehicle Type</p>
            <p className="font-bold text-[#0B3322] dark:text-[#EEFAF3] mt-0.5">
              {data?.profile?.vehicleType || 'Not configured'}
            </p>
          </div>
          <div className="bg-[#F7FAF8] dark:bg-[#12281E] p-3 rounded-xl border border-[#E8F0EB] dark:border-[#1E4130]">
            <p className="text-[#6B8B7B] dark:text-[#88B8A0]">Payload Capacity</p>
            <p className="font-bold text-[#0B3322] dark:text-[#EEFAF3] mt-0.5">
              {data?.profile?.vehicleCapacityKg ?? 0} kg
            </p>
          </div>
          <div className="bg-[#F7FAF8] dark:bg-[#12281E] p-3 rounded-xl border border-[#E8F0EB] dark:border-[#1E4130]">
            <p className="text-[#6B8B7B] dark:text-[#88B8A0]">License Plate</p>
            <p className="font-bold text-[#0B3322] dark:text-[#EEFAF3] mt-0.5">
              {data?.profile?.vehiclePlate || 'Unassigned'}
            </p>
          </div>
        </div>
      </div>

      <LocationShareWidget
        variant="card"
        onLocationUpdated={onLocationUpdated}
      />
    </div>
  );
}

// ─── Section 7: Notifications ──────────────────────────────────

function NotificationsSection({
  onUnreadCountChange,
}: {
  onUnreadCountChange?: (count: number) => void;
}) {
  const [notifications, setNotifications] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    try {
      const res = await workerApi.notifications();
      const items = res?.data || [];
      setNotifications(items);
      onUnreadCountChange?.(items.filter((n: any) => !n.isRead).length);
    } catch {
      setNotifications([]);
    } finally {
      setLoading(false);
    }
  }, [onUnreadCountChange]);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  const handleMarkRead = async (n: any) => {
    if (n.isRead) return;
    setNotifications((prev) => {
      const next = prev.map((item) => (item.id === n.id ? { ...item, isRead: true } : item));
      onUnreadCountChange?.(next.filter((item) => !item.isRead).length);
      return next;
    });
    try {
      await workerApi.markNotificationRead(n.id);
    } catch {
      // ignore non-blocking failure
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-black text-[#0B3322] dark:text-[#EEFAF3]">System Alerts & Broadcasts</h2>
          <p className="text-xs text-[#517663] dark:text-[#88B8A0]">
            Important notifications on order assignments, route adjustments, and cash remittance audits.
          </p>
        </div>
        <button
          onClick={loadNotifications}
          className="p-2 rounded-xl bg-white dark:bg-[#0D2118] border border-[#D7E6DD] dark:border-[#1E4130] text-[#075C3B] dark:text-[#34D399] hover:bg-[#EBF6EE] dark:hover:bg-[#163828] transition-colors cursor-pointer"
        >
          <RefreshCw className="w-4 h-4" />
        </button>
      </div>

      {loading ? (
        <div className="py-16 text-center">
          <Loader2 className="w-7 h-7 text-[#075C3B] dark:text-[#34D399] animate-spin mx-auto mb-2" />
          <p className="text-xs text-[#517663] dark:text-[#88B8A0]">Loading notifications...</p>
        </div>
      ) : notifications.length === 0 ? (
        <div className="bg-white dark:bg-[#0D2118] rounded-2xl border border-[#E3EDE6] dark:border-[#1E4130] p-12 text-center">
          <Bell className="w-10 h-10 text-[#7B998A] dark:text-[#5B806E] mx-auto mb-3 opacity-60" />
          <h3 className="text-sm font-bold text-[#0B3322] dark:text-[#EEFAF3]">No New Notifications</h3>
          <p className="text-xs text-[#6B8B7B] dark:text-[#88B8A0] mt-1">
            You are all caught up!
          </p>
        </div>
      ) : (
        <div className="divide-y divide-[#EDF5F0] dark:divide-[#1A3326] bg-white dark:bg-[#0D2118] rounded-2xl border border-[#E3EDE6] dark:border-[#1E4130] p-4">
          {notifications.map(n => (
            <button
              type="button"
              key={n.id}
              onClick={() => handleMarkRead(n)}
              className={`w-full text-left py-3.5 first:pt-1 last:pb-1 flex items-start gap-3 transition-colors rounded-xl px-2 cursor-pointer ${
                !n.isRead ? 'bg-emerald-50/60 dark:bg-emerald-950/20' : ''
              }`}
            >
              <div className="w-8 h-8 rounded-full bg-[#EBF5EE] dark:bg-[#163828] text-[#075C3B] dark:text-[#34D399] flex items-center justify-center shrink-0 mt-0.5">
                <Bell className="w-4 h-4" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {!n.isRead && <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />}
                    <h4 className="text-xs font-bold text-[#0B3322] dark:text-[#EEFAF3] truncate">{n.title}</h4>
                  </div>
                  <span className="text-[10px] text-[#7B998A] dark:text-[#6E9581] shrink-0">
                    {new Date(n.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
                <p className="text-xs text-[#517663] dark:text-[#97C2AC] mt-0.5">{n.message}</p>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Section 8: Support & Incidents ────────────────────────────

function IncidentsSection({
  activeJobId,
  onOpenReportModal,
}: {
  activeJobId: string | null;
  onOpenReportModal: () => void;
}) {
  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-black text-[#0B3322] dark:text-[#EEFAF3]">Support & Incident Management</h2>
        <p className="text-xs text-[#517663] dark:text-[#88B8A0]">
          24/7 delivery hotline, exception reporting, and cargo dispute resolution.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white dark:bg-[#0D2118] rounded-2xl border border-[#E3EDE6] dark:border-[#1E4130] p-5 shadow-xs space-y-3">
          <div className="w-10 h-10 rounded-xl bg-[#E8F6EE] dark:bg-[#163828] text-[#075C3B] dark:text-[#34D399] flex items-center justify-center">
            <PhoneCall className="w-5 h-5" />
          </div>
          <div>
            <h4 className="text-sm font-bold text-[#0B3322] dark:text-[#EEFAF3]">Direct Dispatch Hotline</h4>
            <p className="text-xs text-[#6B8B7B] dark:text-[#88B8A0] mt-0.5">
              For live road emergencies, mechanical breakdowns, or hostile route conditions:
            </p>
            <p className="text-base font-black text-[#075C3B] dark:text-[#34D399] mt-2">
              8899 / +251 911 234 567
            </p>
          </div>
        </div>

        <div className="bg-white dark:bg-[#0D2118] rounded-2xl border border-[#E3EDE6] dark:border-[#1E4130] p-5 shadow-xs space-y-3">
          <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-900/50 text-amber-700 dark:text-amber-300 flex items-center justify-center">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div>
            <h4 className="text-sm font-bold text-[#0B3322] dark:text-[#EEFAF3]">File Incident Report</h4>
            <p className="text-xs text-[#6B8B7B] dark:text-[#88B8A0] mt-0.5">
              Log handover quantity mismatches, damaged agricultural goods, unreachable buyers, or road closures.
            </p>
            <button
              onClick={onOpenReportModal}
              disabled={!activeJobId}
              className="mt-3 px-4 py-2 rounded-xl bg-[#075C3B] hover:bg-[#05462D] text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
            >
              {activeJobId ? 'Report Incident on Active Delivery' : 'No Active Job to Report'}
            </button>
          </div>
        </div>
      </div>

      <div className="bg-white dark:bg-[#0D2118] rounded-2xl border border-[#E3EDE6] dark:border-[#1E4130] p-5 shadow-xs space-y-3">
        <h4 className="text-sm font-bold text-[#0B3322] dark:text-[#EEFAF3]">Logistics Exception Guidelines</h4>
        <ul className="text-xs text-[#517663] dark:text-[#88B8A0] space-y-2 list-disc pl-4">
          <li>
            <strong>Perishable Produce Protection:</strong> If a buyer cannot be reached within 15 minutes, never leave perishable produce unattended. File an incident and return the batch to the designated pickup cooperative hub.
          </li>
          <li>
            <strong>Cash on Delivery (COD) Protection:</strong> Never release goods before receiving the exact cash total or confirming digital payment verification.
          </li>
          <li>
            <strong>Weight & Packaging Discrepancies:</strong> Verify agricultural batch weight on pickup handover. If the actual weight exceeds your vehicle capacity, reject pickup immediately via the incident report tool.
          </li>
        </ul>
      </div>
    </div>
  );
}

// ─── Main Worker Dashboard Page ───────────────────────────────

function WorkerDashboardContent(props: any) {
  const initialSection = props?.initialSection as NavKey | undefined;
  const router = useRouter();
  const params = useParams();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const isJustSubmitted = searchParams?.get('onboardingSuccess') === 'true';
  const [dismissSubmitted, setDismissSubmitted] = useState(false);
  const { user } = useAuth();

  // Determine active section from URL param, pathname, or prop
  const currentNavKey: NavKey = useMemo(() => {
    if (initialSection) return initialSection;
    const urlSec = params?.section as string;
    if (urlSec && NAV_ITEMS.some((i) => i.key === urlSec)) {
      return urlSec as NavKey;
    }
    const match = NAV_ITEMS.find(
      (i) => i.key !== 'dashboard' && pathname?.includes(`/dashboard/worker/${i.key}`)
    );
    if (match) return match.key;
    return 'dashboard';
  }, [initialSection, params, pathname]);

  const [activeSection, setActiveSection] = useState<NavKey>(currentNavKey);

  useEffect(() => {
    setActiveSection(currentNavKey);
  }, [currentNavKey]);

  const navigateToSection = (key: NavKey) => {
    setActiveSection(key);
    router.push(key === 'dashboard' ? '/dashboard/worker' : `/dashboard/worker/${key}`);
  };

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [dashData, setDashData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  // Modals state
  const [routeModalOpen, setRouteModalOpen] = useState(false);
  const [vehicleModalOpen, setVehicleModalOpen] = useState(false);
  const [supportModalOpen, setSupportModalOpen] = useState(false);
  const [profileDropdownOpen, setProfileDropdownOpen] = useState(false);
  const [adminModalOpen, setAdminModalOpen] = useState(false);
  const [incidentModalOpen, setIncidentModalOpen] = useState(false);
  const [locationPromptModalOpen, setLocationPromptModalOpen] = useState(false);

  // Nearby requests loaded strictly from real delivery offers API
  const [nearbyRequests, setNearbyRequests] = useState<NearbyRequestItem[]>([]);
  const [dashError, setDashError] = useState<string | null>(null);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [queuedCount, setQueuedCount] = useState<number>(0);
  const [syncingQueue, setSyncingQueue] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Vehicle settings synced from worker profile
  const [vehicleState, setVehicleState] = useState({
    vehicleType: 'MOTORCYCLE',
    capacityKg: 0,
    plate: '',
    usableCargoVolumeM3: 0,
    hasRefrigeration: false,
  });

  // Toast notification
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  // Load Dashboard & Live Nearby Offers from backend
  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setDashError(null);
    try {
      const [res, offersRes, notifRes] = await Promise.all([
        workerApi.dashboard(),
        workerApi.offers().catch(() => ({ data: [] })),
        workerApi.notifications().catch(() => ({ data: [] })),
      ]);
      if (res?.data) {
        setDashData(res.data);
        if (res.data.profile) {
          setVehicleState({
            vehicleType: res.data.profile.vehicleType || 'MOTORCYCLE',
            capacityKg: res.data.profile.vehicleCapacityKg || 0,
            plate: res.data.profile.vehiclePlate || '',
            usableCargoVolumeM3: res.data.profile.usableCargoVolumeM3 || 0,
            hasRefrigeration: Boolean(res.data.profile.hasRefrigeration),
          });
        }
      } else {
        setDashData(null);
      }
      const notifs = Array.isArray(notifRes?.data) ? notifRes.data : [];
      setUnreadCount(notifs.filter((n: any) => !n.isRead).length);
      const rawOffers: any[] = Array.isArray(offersRes?.data) ? offersRes.data : [];
      setNearbyRequests(
        rawOffers.slice(0, 5).map((o: any) => ({
          id: o.offerId,
          title: o.productSummary || o.product || 'Agricultural Order',
          distance: o.distanceKm != null ? `${Number(o.distanceKm).toFixed(1)} km` : 'Distance pending GPS',
          location: o.pickupAddress || o.pickupLocation || o.dropoffAddress || 'Location pending',
          fee: Number(o.deliveryFee || 0),
          weightKg: Number(o.quantityKg ?? o.weightKg ?? 0),
          timerMinutes: Math.max(
            1,
            Math.ceil((new Date(o.expiresAt || Date.now()).getTime() - Date.now()) / 60000)
          ),
          image: o.productImage || o.imageUrl || null,
          accepted: o.status === 'ACCEPTED',
        }))
      );
    } catch (err: any) {
      setDashData(null);
      setNearbyRequests([]);
      setDashError(err?.message || 'Unable to load courier dashboard data from database.');
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const syncOfflineQueue = useCallback(async () => {
    const q = getOfflineQueue();
    setQueuedCount(q.length);
    if (q.length === 0 || (typeof navigator !== 'undefined' && !navigator.onLine)) return;
    setSyncingQueue(true);
    try {
      const result = await flushOfflineQueue();
      setQueuedCount(getOfflineQueue().length);
      if (result.synced > 0) {
        showToast(`Synced ${result.synced} offline delivery action${result.synced > 1 ? 's' : ''}.`);
        loadDashboard();
      }
    } finally {
      setSyncingQueue(false);
    }
  }, [loadDashboard]);

  useEffect(() => {
    setQueuedCount(getOfflineQueue().length);
    if (typeof navigator !== 'undefined' && navigator.onLine && getOfflineQueue().length > 0) {
      syncOfflineQueue();
    }
    const handleOnline = () => {
      syncOfflineQueue();
    };
    const handleQueueChange = () => {
      setQueuedCount(getOfflineQueue().length);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('agrimarket:offline-queue-changed', handleQueueChange);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('agrimarket:offline-queue-changed', handleQueueChange);
    };
  }, [syncOfflineQueue]);

  // Dynamic calculation of verification status
  const isWorkerVerified = useMemo(() => {
    if (dashData?.profile?.verificationStatus === 'VERIFIED') return true;
    if (user?.isVerified === true) return true;
    if ((user as any)?.deliveryProfile?.verificationStatus === 'VERIFIED') return true;
    return false;
  }, [dashData?.profile?.verificationStatus, user]);

  // Continuous foreground GPS streaming when courier is consented and ONLINE or actively delivering
  const shouldStreamGps = Boolean(
    (dashData?.profile as any)?.locationConsentGranted &&
      (dashData?.profile?.availability === 'ONLINE' || dashData?.activeJob)
  );
  const workerLiveBroadcast = useWorkerLocationBroadcast({
    enabled: shouldStreamGps,
    deliveryJobId: dashData?.activeJob?.id,
  });

  // Proactively ask worker to enable GPS if verified & consent not yet granted in session
  useEffect(() => {
    if (loading || !dashData?.profile || !isWorkerVerified) return;
    const hasConsent = Boolean((dashData.profile as any).locationConsentGranted);
    if (hasConsent) return;
    if (typeof window !== 'undefined') {
      const promptKey = 'agrimarket_worker_gps_prompt_shown_v1';
      if (window.sessionStorage.getItem(promptKey) === '1') return;
      window.sessionStorage.setItem(promptKey, '1');
    }
    setLocationPromptModalOpen(true);
  }, [loading, dashData, isWorkerVerified]);

  // Handler: Accept nearby delivery request
  const handleAcceptNearbyRequest = async (item: NearbyRequestItem) => {
    if (!isWorkerVerified) {
      showToast('⚠️ Order Acceptance Locked: Courier verification pending administrator review.');
      return;
    }
    try {
      if (item.id) {
        await workerApi.acceptOffer(item.id);
      }
      setNearbyRequests(prev =>
        prev.map(r => (r.id === item.id ? { ...r, accepted: true } : r))
      );
      showToast(`Accepted "${item.title}"! Added to active delivery queue.`);
      loadDashboard();
    } catch (err: any) {
      showToast(err?.message || 'Error accepting order offer.');
    }
  };

  // Handler: Save vehicle
  const handleSaveVehicle = async (v: {
    vehicleType: string;
    capacityKg: number;
    plate: string;
    usableCargoVolumeM3?: number;
    hasRefrigeration?: boolean;
  }) => {
    try {
      await workerApi.updateProfile({
        vehicleType: v.vehicleType,
        vehiclePlate: v.plate,
        vehicleCapacityKg: v.capacityKg,
        ...(v.usableCargoVolumeM3 !== undefined ? { usableCargoVolumeM3: v.usableCargoVolumeM3 } : {}),
        ...(v.hasRefrigeration !== undefined ? { hasRefrigeration: v.hasRefrigeration } : {}),
      });
      setVehicleState({
        vehicleType: v.vehicleType,
        capacityKg: v.capacityKg,
        plate: v.plate,
        usableCargoVolumeM3: v.usableCargoVolumeM3 || 0,
        hasRefrigeration: Boolean(v.hasRefrigeration),
      });
      showToast('Vehicle information updated successfully!');
      loadDashboard();
    } catch (err: any) {
      showToast(err?.message || 'Unable to update vehicle details. Verified vehicles require admin review.');
    }
  };

  const handleLogout = async () => {
    await logout();
  };

  // Active delivery job ID if exists
  const activeJobId = dashData?.activeJob?.id || null;

  // Sidebar Component
  const SidebarContent = () => (
    <div className="flex flex-col h-full bg-[#003D31] text-white">
      {/* Brand Header */}
      <div className="px-5 py-5 border-b border-[#064E3F] flex items-center justify-between">
        <Link href="/" className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-[#10B981]/20 flex items-center justify-center shrink-0">
            <svg className="w-5 h-5" viewBox="0 0 36 36" fill="none">
              <path d="M18 4C18 4 23 11 23 18C23 21 21 24 18 25C15 24 13 21 13 18C13 11 18 4 18 4Z" fill="#10B981" />
              <path d="M16 26C16 26 9 24 7 18C5 12 11 9 11 9C11 9 13 16 17 21C17.5 21.6 18 22.2 18 22.2" fill="#059669" />
              <path d="M20 26C20 26 27 24 29 18C31 12 25 9 25 9C25 9 23 16 19 21C18.5 21.6 18 22.2 18 22.2" fill="#34D399" />
            </svg>
          </div>
          <div>
            <span className="font-black text-white text-base tracking-tight leading-none">AgriMarket</span>
            <p className="text-[9px] text-[#71A88F] font-semibold tracking-wider uppercase mt-0.5">
              Delivery Worker Hub
            </p>
          </div>
        </Link>
      </div>

      {/* Navigation Items (All 9 sections from delivery.md) */}
      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {NAV_ITEMS.map(item => {
          const Icon = item.icon;
          const isActive = activeSection === item.key;

          let badgeText: string | number | null = null;
          if ('badgeKey' in item) {
            if (item.badgeKey === 'availableOrders' && (dashData?.metrics?.availableOrders ?? 0) > 0) {
              badgeText = dashData?.metrics?.availableOrders ?? null;
            } else if (item.badgeKey === 'intercityBadge') {
              const activeIc = dashData?.metrics?.activeIntercityShipments ?? 0;
              const availIc = dashData?.metrics?.availableIntercityShipments ?? 0;
              if (activeIc > 0) badgeText = 'RUN';
              else if (availIc > 0) badgeText = availIc;
            } else if (item.badgeKey === 'hasActive' && dashData?.activeJob) {
              badgeText = 'LIVE';
            } else if (item.badgeKey === 'notifications' && unreadCount > 0) {
              badgeText = unreadCount;
            }
          }

          return (
            <Link
              key={item.key}
              href={item.key === 'dashboard' ? '/dashboard/worker' : `/dashboard/worker/${item.key}`}
              onClick={() => {
                setActiveSection(item.key as NavKey);
                setSidebarOpen(false);
              }}
              className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${isActive
                ? 'bg-[#027A5B] text-white shadow-sm'
                : 'text-[#A2C2B5] hover:bg-[#054E3F] hover:text-white'
                }`}
            >
              <div className="flex items-center gap-3">
                <Icon className={`w-4 h-4 ${isActive ? 'text-white' : 'text-[#8AA899]'}`} />
                <span>{item.label}</span>
              </div>
              {badgeText && (
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${badgeText === 'LIVE' ? 'bg-amber-500 text-white animate-pulse' : 'bg-[#10B981] text-white'
                    }`}
                >
                  {badgeText}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      {/* Need Help Card */}
      <div className="p-3.5 border-t border-[#064E3F]">
        <div className="bg-[#085441] rounded-2xl p-3.5 border border-[#0D6B53]">
          <p className="text-[11px] font-bold text-white mb-2">Need Help?</p>
          <button
            onClick={() => setSupportModalOpen(true)}
            className="w-full py-2 px-3 rounded-xl bg-[#027A5B] hover:bg-[#038C68] text-white text-xs font-bold transition-colors flex items-center justify-center gap-2 cursor-pointer shadow-xs"
          >
            <Headphones className="w-3.5 h-3.5 text-emerald-300" />
            <span>Contact Support</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F4F7F5] dark:bg-[#07130D] flex font-sans text-slate-800 dark:text-[#E6F4ED] transition-colors duration-200">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:fixed lg:left-0 lg:top-0 lg:bottom-0 lg:w-60 lg:z-30 shadow-[4px_0_24px_rgba(0,0,0,0.06)]">
        <SidebarContent />
      </aside>

      {/* Mobile Sidebar Overlay Drawer */}
      {sidebarOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setSidebarOpen(false)} />
          <div className="relative w-64 max-w-full h-full z-10">
            <SidebarContent />
          </div>
          <button
            onClick={() => setSidebarOpen(false)}
            className="absolute top-4 right-4 w-9 h-9 rounded-full bg-white/90 dark:bg-[#003D31] text-slate-800 dark:text-white flex items-center justify-center shadow-md cursor-pointer z-20"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      )}

      {/* Main Content Container */}
      <div className="flex-1 flex flex-col lg:ml-60 min-w-0 pb-20 lg:pb-0">
        <header className="sticky top-0 z-40 bg-white/95 dark:bg-[#0A1812]/95 backdrop-blur-md border-b border-[#E3EDE6] dark:border-[#1A3326] h-16 px-4 sm:px-6 flex items-center justify-between gap-4 shadow-xs transition-colors">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-xl text-[#0B3322] dark:text-[#EEFAF3] hover:bg-[#EBF6EE] dark:hover:bg-[#163828] transition-colors cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="hidden sm:flex items-center gap-2 px-3.5 py-2 rounded-full bg-[#F0F5F2] dark:bg-[#12281E] w-64 lg:w-72 border border-transparent dark:border-[#1E4130] focus-within:border-[#BDE0CB] dark:focus-within:border-[#224A37] focus-within:bg-white dark:focus-within:bg-[#0D2118] transition-all">
              <Search className="w-4 h-4 text-[#7B998A] dark:text-[#5B806E]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && searchQuery.trim() && activeSection !== 'offers' && activeSection !== 'deliveries') {
                    navigateToSection('deliveries');
                  }
                }}
                placeholder="Search orders or addresses..."
                className="w-full bg-transparent text-xs text-[#0B3322] dark:text-[#EEFAF3] placeholder-[#8EA89B] dark:placeholder-[#4E7361] focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="text-[#7B998A] hover:text-[#0B3322] dark:hover:text-white cursor-pointer"
                  aria-label="Clear search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3">
            {queuedCount > 0 && (
              <button
                type="button"
                onClick={syncOfflineQueue}
                disabled={syncingQueue}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-amber-100 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300 text-[11px] font-bold cursor-pointer"
                title="Click to sync offline delivery actions"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncingQueue ? 'animate-spin' : ''}`} />
                <span>{queuedCount} Queued</span>
              </button>
            )}

            <LocationShareWidget
              variant="pill"
              onLocationUpdated={() => loadDashboard()}
            />

            <LanguageSelector />

            <ThemeToggle />

            <button
              onClick={() => navigateToSection('notifications')}
              aria-label="Notifications"
              className="relative p-2 rounded-full text-[#47705B] dark:text-[#88B8A0] hover:text-[#0B3322] dark:hover:text-white hover:bg-[#F0F5F2] dark:hover:bg-[#12281E] transition-colors cursor-pointer"
            >
              <Bell className="w-5 h-5" />
              {unreadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-rose-500 text-white text-[9px] font-black flex items-center justify-center border border-white dark:border-[#0A1812]">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </button>

            <div className="relative">
              <button
                onClick={() => setProfileDropdownOpen(p => !p)}
                className="flex items-center gap-2.5 p-1 sm:pr-3 rounded-full hover:bg-[#F0F5F2] dark:hover:bg-[#163828] transition-colors cursor-pointer"
              >
                <UserAvatar
                  name={user?.fullName || dashData?.worker?.fullName || 'Delivery Partner'}
                  src={(user as any)?.avatarUrl || (dashData?.worker as any)?.avatarUrl}
                  size="sm"
                />
                <div className="hidden md:block text-left leading-tight">
                  <p className="text-xs font-bold text-[#0B3322] dark:text-[#EEFAF3]">
                    {user?.fullName || dashData?.worker?.fullName || 'Delivery Partner'}
                  </p>
                  <p className="text-[10px] text-[#719985] dark:text-[#88B8A0] font-semibold">Delivery Worker</p>
                </div>
                <ChevronDown className="w-3.5 h-3.5 text-[#719985] dark:text-[#88B8A0]" />
              </button>

              {profileDropdownOpen && (
                <div className="absolute right-0 mt-2 w-48 bg-white dark:bg-[#0D2118] rounded-2xl border border-[#E3EDE6] dark:border-[#1E4130] shadow-xl p-2 z-30 animate-in fade-in duration-150">
                  <button
                    onClick={() => {
                      navigateToSection('vehicle');
                      setProfileDropdownOpen(false);
                    }}
                    className="w-full text-left px-3 py-2 text-xs font-semibold text-[#0B3322] dark:text-[#EEFAF3] hover:bg-[#F0F5F2] dark:hover:bg-[#163828] rounded-xl flex items-center gap-2"
                  >
                    <User className="w-3.5 h-3.5 text-[#075C3B] dark:text-[#34D399]" />
                    Profile & Vehicle
                  </button>
                  <button
                    onClick={() => {
                      setSupportModalOpen(true);
                      setProfileDropdownOpen(false);
                    }}
                    className="w-full text-left px-3 py-2 text-xs font-semibold text-[#0B3322] dark:text-[#EEFAF3] hover:bg-[#F0F5F2] dark:hover:bg-[#163828] rounded-xl flex items-center gap-2"
                  >
                    <Headphones className="w-3.5 h-3.5 text-[#075C3B] dark:text-[#34D399]" />
                    Support Desk
                  </button>
                  <button
                    onClick={() => {
                      setAdminModalOpen(true);
                      setProfileDropdownOpen(false);
                    }}
                    className="w-full text-left px-3 py-2 text-xs font-semibold text-[#0B3322] dark:text-[#EEFAF3] hover:bg-[#F0F5F2] dark:hover:bg-[#163828] rounded-xl flex items-center gap-2"
                  >
                    <ShieldCheck className="w-3.5 h-3.5 text-[#075C3B] dark:text-[#34D399]" />
                    GPS Audit Trail
                  </button>
                  <div className="my-1 border-t border-[#EDF5F0] dark:border-[#1A3326]" />
                  <button
                    onClick={handleLogout}
                    className="w-full text-left px-3 py-2 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-xl flex items-center gap-2"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Sign Out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* ─── Page Content Body ─── */}
        <main className="p-4 sm:p-6 lg:p-7 max-w-7xl mx-auto w-full space-y-4">
          {dashError && (
            <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 flex items-center justify-between gap-3 text-xs">
              <span className="font-semibold">{dashError}</span>
              <button
                onClick={loadDashboard}
                className="px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold cursor-pointer shrink-0"
              >
                Retry
              </button>
            </div>
          )}

          {/* Onboarding Success Celebration Banner */}
          {isJustSubmitted && !dismissSubmitted && (
            <div className="p-4 sm:p-5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-950 dark:text-emerald-100 shadow-sm flex items-start justify-between gap-4 animate-in fade-in duration-200">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                  <Sparkles className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                </div>
                <div>
                  <h3 className="font-bold text-sm sm:text-base">🎉 Courier Application Submitted Successfully!</h3>
                  <p className="text-xs sm:text-sm text-emerald-800/90 dark:text-emerald-300/90 mt-0.5">
                    Welcome to your AgriMarket Delivery Worker Hub! Your vehicle details, driving license, and credentials have been submitted for administrator review. You can explore your dispatch portal and GPS tools while awaiting approval. Delivery order acceptance and live broadcast dispatches will activate as soon as your account is verified.
                  </p>
                </div>
              </div>
              <button
                onClick={() => setDismissSubmitted(true)}
                className="text-xs font-bold text-emerald-700 hover:text-emerald-900 dark:text-emerald-300 dark:hover:text-emerald-100 shrink-0 p-1 hover:bg-emerald-100/50 dark:hover:bg-emerald-900/40 rounded-lg transition-colors cursor-pointer"
                title="Dismiss"
              >
                ✕
              </button>
            </div>
          )}

          {activeSection === 'dashboard' && (
            <DashboardSection
              data={dashData}
              nearbyRequests={nearbyRequests}
              isVerified={isWorkerVerified}
              workerCoords={workerLiveBroadcast.coordinates}
              hasLocationConsent={Boolean((dashData?.profile as any)?.locationConsentGranted)}
              onAcceptNearbyRequest={handleAcceptNearbyRequest}
              onNavigateSection={navigateToSection}
              onOpenRouteModal={() => setRouteModalOpen(true)}
              onOpenVehicleModal={() => setVehicleModalOpen(true)}
              onOpenLocationModal={() => setLocationPromptModalOpen(true)}
            />
          )}

          {activeSection === 'offers' && (
            <OffersSection
              isVerified={isWorkerVerified}
              searchQuery={searchQuery}
              onAcceptSuccess={(jobId) => {
                showToast('Offer accepted! Starting delivery job.');
                loadDashboard();
                navigateToSection('active');
              }}
            />
          )}

          {activeSection === 'intercity' && (
            <IntercityFreightSection
              profile={dashData?.profile}
              onRefreshDashboard={loadDashboard}
              onToast={showToast}
            />
          )}

          {activeSection === 'active' && (
            <ActiveDeliverySection
              onStatusUpdated={loadDashboard}
              onNavigateSection={navigateToSection}
            />
          )}

          {activeSection === 'deliveries' && (
            <DeliveriesSection
              searchQuery={searchQuery}
              onSelectActive={() => navigateToSection('active')}
            />
          )}

          {activeSection === 'earnings' && <EarningsSection />}

          {activeSection === 'vehicle' && (
            <VehicleSection
              data={dashData}
              onOpenVehicleModal={() => setVehicleModalOpen(true)}
              onLocationUpdated={loadDashboard}
              onAvailabilityChanged={(online) => {
                showToast(`Status updated to ${online ? 'Online' : 'Offline'}`);
                loadDashboard();
              }}
            />
          )}

          {activeSection === 'notifications' && (
            <NotificationsSection onUnreadCountChange={setUnreadCount} />
          )}

          {activeSection === 'incidents' && (
            <IncidentsSection
              activeJobId={activeJobId}
              onOpenReportModal={() => setIncidentModalOpen(true)}
            />
          )}

          {activeSection === 'settings' && (
            <div className="bg-white dark:bg-[#0D2118] rounded-2xl border border-[#E3EDE6] dark:border-[#1E4130] p-6 max-w-lg space-y-4">
              <h3 className="text-base font-black text-[#0B3322] dark:text-[#EEFAF3]">Driver Preferences</h3>
              <div className="space-y-3 text-xs">
                <label className="flex items-center justify-between p-3 rounded-xl bg-[#F8FAF9] dark:bg-[#12281E] border border-[#E8F0EB] dark:border-[#1E4130]">
                  <span className="font-bold text-[#0B3322] dark:text-[#EEFAF3]">Sound Alerts on New Order Offer</span>
                  <input type="checkbox" defaultChecked className="accent-[#075C3B]" />
                </label>
                <label className="flex items-center justify-between p-3 rounded-xl bg-[#F8FAF9] dark:bg-[#12281E] border border-[#E8F0EB] dark:border-[#1E4130]">
                  <span className="font-bold text-[#0B3322] dark:text-[#EEFAF3]">Auto-calculate Toll Routes</span>
                  <input type="checkbox" defaultChecked className="accent-[#075C3B]" />
                </label>
                <div className="flex items-center justify-between p-3 rounded-xl bg-[#F8FAF9] dark:bg-[#12281E] border border-[#E8F0EB] dark:border-[#1E4130]">
                  <span className="font-bold text-[#0B3322] dark:text-[#EEFAF3]">Theme Mode</span>
                  <LanguageSelector />

            <ThemeToggle />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-[#F8FAF9] dark:bg-[#12281E] border border-[#E8F0EB] dark:border-[#1E4130]">
                  <span className="font-bold text-[#0B3322] dark:text-[#EEFAF3]">Preferred Language</span>
                  <LanguageSelector
                    variant="select"
                    ariaLabel="Preferred Language"
                    onResult={(res) => {
                      showToast(
                        res.success
                          ? 'Language preference saved to your account'
                          : res.error || 'Could not update language preference'
                      );
                    }}
                  />
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* ─── Modals ─── */}
      <FullRouteModal
        open={routeModalOpen}
        onClose={() => setRouteModalOpen(false)}
        activeJob={dashData?.activeJob || null}
        todayJobs={dashData?.todayJobs || []}
        nearbyRequests={nearbyRequests}
      />

      <EditVehicleModal
        open={vehicleModalOpen}
        onClose={() => setVehicleModalOpen(false)}
        initialType={vehicleState.vehicleType}
        initialCapacity={vehicleState.capacityKg}
        initialPlate={vehicleState.plate}
        initialVolumeM3={vehicleState.usableCargoVolumeM3}
        initialRefrigeration={vehicleState.hasRefrigeration}
        onSave={handleSaveVehicle}
      />

      <ContactSupportModal
        open={supportModalOpen}
        onClose={() => setSupportModalOpen(false)}
      />

      <AdminLocationViewModal
        open={adminModalOpen}
        onClose={() => setAdminModalOpen(false)}
      />

      <ReportIncidentModal
        open={incidentModalOpen}
        onClose={() => setIncidentModalOpen(false)}
        jobId={activeJobId}
        onIncidentReported={() => {
          showToast('Incident reported to dispatch desk.');
          loadDashboard();
        }}
      />

      <LocationConsentModal
        open={locationPromptModalOpen}
        onClose={() => setLocationPromptModalOpen(false)}
        purpose="DELIVERY_DISPATCH"
        onLocationShared={() => {
          showToast('Live GPS enabled! Dispatch can now match nearest delivery requests.');
          setLocationPromptModalOpen(false);
          loadDashboard();
        }}
      />

      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-20 sm:bottom-6 right-6 z-50 bg-[#0B3322] text-white px-4 py-3 rounded-2xl shadow-xl flex items-center gap-2.5 text-xs font-bold border border-[#16573C] animate-in slide-in-from-bottom duration-200">
          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Native-style Mobile Bottom Tab Bar */}
      <WorkerBottomNav
        activeSection={activeSection}
        onSelectSection={(sec) => setActiveSection(sec)}
        onOpenMenu={() => setSidebarOpen(true)}
        activeJobsCount={dashData?.profile?.activeJobCount || (dashData?.activeJob ? 1 : 0)}
        availableOrdersCount={dashData?.metrics?.availableOrders || nearbyRequests.filter((r) => !r.accepted).length}
      />
    </div>
  );
}

export default function WorkerDashboardPage(props: any) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#F4F7F5] dark:bg-[#07130D] flex items-center justify-center">
          <div className="w-8 h-8 rounded-full border-2 border-emerald-600 border-t-transparent animate-spin" />
        </div>
      }
    >
      <WorkerDashboardContent {...props} />
    </Suspense>
  );
}
