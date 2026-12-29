'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  ShieldCheck,
  MapPin,
  Trash2,
  RefreshCw,
  Filter,
  CheckCircle2,
  Clock,
  Lock,
  Truck,
} from 'lucide-react';
import { locationApi, AdminLocationRecordItem } from '@/lib/locationApi';
import { useAuth } from '@/context/AuthContext';
import { ActionDialogModal } from '@/components/ui/ActionDialogModal';
import { PaginationBar } from '@/components/ui/PaginationBar';
import {
  LocationMap,
  DeliveryWorkerMarker,
  CustomerLocationMarker,
  LocationStatusIndicator,
} from '@/components/map';

export default function AdminLocationsPage() {
  const { user } = useAuth();
  const [records, setRecords] = useState<AdminLocationRecordItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [purposeFilter, setPurposeFilter] = useState<string>('ALL');
  const [includeRevoked, setIncludeRevoked] = useState(true);
  const [isAuthorized, setIsAuthorized] = useState<boolean>(true);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [fleetOverview, setFleetOverview] = useState<any | null>(null);
  const [fleetLoading, setFleetLoading] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const userRole = user?.role || null;

  const fetchRecords = useCallback(async () => {
    setLoading(true);
    setFleetLoading(true);
    setError(null);
    try {
      const [res, fleet] = await Promise.all([
        locationApi.getAdminRecords({
          limit: 100,
          purpose: purposeFilter !== 'ALL' ? purposeFilter : undefined,
          includeRevoked,
        }),
        locationApi.getAdminFleetOverview().catch(() => null),
      ]);
      const payload = (res as any)?.records ? res : (res as any)?.data;
      if (payload?.records) {
        setRecords(payload.records);
      } else {
        setRecords([]);
      }
      if (fleet) {
        setFleetOverview(fleet);
      }
    } catch (err: any) {
      if (err?.message?.includes('AUTH_REQUIRED') || err?.message?.includes('Forbidden')) {
        setIsAuthorized(false);
        setError('Access denied: You do not possess ADMIN or SUPERADMIN privileges required to inspect user GPS audit records.');
      } else {
        setError(err?.message || 'Unable to load location audit records.');
      }
    } finally {
      setLoading(false);
      setFleetLoading(false);
    }
  }, [purposeFilter, includeRevoked]);

  useEffect(() => {
    fetchRecords();
  }, [fetchRecords]);

  const confirmDelete = async () => {
    if (!confirmDeleteId) return;
    const id = confirmDeleteId;
    setDeletingId(id);
    setActionError(null);
    try {
      await locationApi.deleteAdminRecord(id);
      setRecords(prev => prev.filter(r => r.id !== id));
      setConfirmDeleteId(null);
      setActionMessage('Record permanently purged in accordance with privacy retention policy.');
      setTimeout(() => setActionMessage(null), 4000);
    } catch (err: any) {
      setActionError(err?.message || 'Failed to delete record.');
    } finally {
      setDeletingId(null);
    }
  };

  const activeCount = records.filter(r => !(r.consent?.isRevoked)).length;
  const revokedCount = records.filter(r => Boolean(r.consent?.isRevoked)).length;

  const fleetWorkers: any[] = fleetOverview?.workers || [];
  const fleetWorkersWithGps = fleetWorkers.filter(
    (w) => typeof w.latitude === 'number' && typeof w.longitude === 'number'
  );
  const fleetBounds = fleetWorkersWithGps.map((w) => ({
    latitude: Number(w.latitude),
    longitude: Number(w.longitude),
  }));

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Page Title */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#142E24] dark:text-[#E6F0EB] font-display flex items-center gap-2.5">
            <ShieldCheck className="w-6 h-6 text-emerald-600 dark:text-emerald-400" />
            <span>GPS Location Audit Console</span>
          </h1>
          <p className="text-sm font-medium text-gray-500 dark:text-gray-400 mt-0.5">
            Consented courier &amp; delivery GPS telemetry logs governed by strict RBAC and retention rules.
          </p>
        </div>
      </div>

      {/* Main Container */}
      <div className="space-y-6">
        {/* Banner with Metrics */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white dark:bg-[#0D2118] p-5 rounded-2xl border border-[#E3EDE6] dark:border-[#1E4130] shadow-xs">
            <p className="text-xs uppercase font-bold text-[#6B8B7B] dark:text-[#88B8A0]">Total Audit Records</p>
            <p className="text-2xl font-black mt-1 text-[#0B3322] dark:text-[#EEFAF3]">{records.length}</p>
          </div>
          <div className="bg-white dark:bg-[#0D2118] p-5 rounded-2xl border border-[#E3EDE6] dark:border-[#1E4130] shadow-xs">
            <p className="text-xs uppercase font-bold text-emerald-600 dark:text-emerald-400">Active Consented Records</p>
            <p className="text-2xl font-black mt-1 text-emerald-700 dark:text-emerald-300">{activeCount}</p>
          </div>
          <div className="bg-white dark:bg-[#0D2118] p-5 rounded-2xl border border-[#E3EDE6] dark:border-[#1E4130] shadow-xs">
            <p className="text-xs uppercase font-bold text-amber-600 dark:text-amber-400">Consent Revoked</p>
            <p className="text-2xl font-black mt-1 text-amber-700 dark:text-amber-300">{revokedCount}</p>
          </div>
        </div>

        {/* Operational Delivery Fleet Live Health & Geospatial Monitoring */}
        {isAuthorized && (
          <div className="bg-white dark:bg-[#0D2118] rounded-3xl border border-[#E3EDE6] dark:border-[#1E4130] p-5 sm:p-6 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-[#0B3322] dark:text-[#EEFAF3] flex items-center gap-2">
                  <Truck className="w-4 h-4 text-emerald-600" />
                  Operational Delivery Fleet &amp; Signal Health
                </h2>
                <p className="text-xs text-[#6B8B7B] dark:text-[#88B8A0]">
                  Shows verified courier positions and stale-signal alerts for active platform dispatch (strictly limited to operational monitoring).
                </p>
              </div>
              {fleetOverview?.summary && (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-bold border border-emerald-200 dark:border-emerald-800">
                    {fleetOverview.summary.activeWorkers} Online / Busy Workers
                  </span>
                  <span className="px-2.5 py-1 rounded-full bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 font-bold border border-sky-200 dark:border-sky-800">
                    {fleetOverview.summary.activeDeliveryJobs} Active Deliveries
                  </span>
                  {fleetOverview.summary.staleSignalWorkers > 0 && (
                    <span className="px-2.5 py-1 rounded-full bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 font-bold border border-amber-200 dark:border-amber-800">
                      {fleetOverview.summary.staleSignalWorkers} Stale GPS Alerts
                    </span>
                  )}
                </div>
              )}
            </div>

            <LocationMap
              boundsPoints={fleetBounds}
              heightClassName="h-64 sm:h-72"
              loading={fleetLoading && !fleetOverview}
              caption={`${fleetWorkersWithGps.length} courier(s) reporting GPS coordinates`}
            >
              {fleetWorkersWithGps.map((w) => (
                <DeliveryWorkerMarker
                  key={w.userId}
                  latitude={w.latitude}
                  longitude={w.longitude}
                  workerName={w.fullName}
                  vehicleType={`${w.vehicleType} (${w.availability})`}
                  isStale={Boolean(w.isStale)}
                  freshnessLabel={w.isStale ? 'Stale signal' : 'Recent telemetry'}
                />
              ))}
              {(fleetOverview?.activeJobs || []).map((job: any) =>
                typeof job.order?.deliveryLatitude === 'number' && typeof job.order?.deliveryLongitude === 'number' ? (
                  <CustomerLocationMarker
                    key={`job-dest-${job.id}`}
                    latitude={job.order.deliveryLatitude}
                    longitude={job.order.deliveryLongitude}
                    title={`Active Dropoff #${String(job.orderId).slice(0, 6)}`}
                    addressLabel={job.order.deliveryAddress}
                  />
                ) : null
              )}
            </LocationMap>

            {fleetWorkers.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {fleetWorkers.slice(0, 6).map((w) => (
                  <div
                    key={w.userId}
                    className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#F8FAF9] dark:bg-[#12281E] border border-[#DCEAE0] dark:border-[#1E4130] text-xs"
                  >
                    <span className="font-bold text-[#0B3322] dark:text-[#EEFAF3]">{w.fullName}</span>
                    <LocationStatusIndicator
                      freshness={w.freshness || 'UNAVAILABLE'}
                      ageSeconds={w.locationAgeSeconds}
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {actionMessage && (
          <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 flex items-center gap-2 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{actionMessage}</span>
          </div>
        )}

        {actionError && (
          <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 flex items-center justify-between gap-2 text-xs font-semibold text-rose-700 dark:text-rose-300">
            <span>{actionError}</span>
            <button type="button" onClick={() => setActionError(null)} className="underline cursor-pointer">
              Dismiss
            </button>
          </div>
        )}

        {/* Access Warning if not admin */}
        {!isAuthorized ? (
          <div className="bg-white dark:bg-[#0D2118] rounded-3xl border border-rose-200 dark:border-rose-900/60 p-8 sm:p-12 text-center max-w-xl mx-auto space-y-4">
            <div className="w-14 h-14 rounded-full bg-rose-100 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto">
              <Lock className="w-7 h-7" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-[#0B3322] dark:text-[#EEFAF3]">
                RBAC Access Denied
              </h2>
              <p className="text-xs text-[#6B8B7B] dark:text-[#88B8A0] mt-1.5 leading-relaxed">
                Precise GPS location telemetry is strictly governed under role-based access control.
                Only authenticated administrators (<span className="font-mono font-bold text-rose-600">ADMIN</span> or <span className="font-mono font-bold text-rose-600">SUPERADMIN</span>) may view the location records.
              </p>
              <p className="text-xs text-slate-400 mt-2">
                Your detected role: <span className="font-mono font-bold uppercase">{userRole || 'GUEST / UNKNOWN'}</span>
              </p>
            </div>
            <div className="pt-2">
              <Link
                href="/login"
                className="inline-block px-5 py-2.5 rounded-xl bg-[#075C3B] text-white text-xs font-bold hover:bg-[#096e47] transition-colors"
              >
                Log In as Administrator
              </Link>
            </div>
          </div>
        ) : (
          <div className="bg-white dark:bg-[#0D2118] rounded-3xl border border-[#E3EDE6] dark:border-[#1E4130] shadow-sm overflow-hidden">
            {/* Filter toolbar */}
            <div className="p-4 sm:p-6 border-b border-[#E3EDE6] dark:border-[#1A3326] flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <div className="flex items-center gap-1.5 text-[#517663] dark:text-[#88B8A0] font-semibold">
                  <Filter className="w-3.5 h-3.5" />
                  <span>Purpose Filter:</span>
                </div>
                <select
                  value={purposeFilter}
                  onChange={e => setPurposeFilter(e.target.value)}
                  className="px-3.5 py-2 rounded-xl bg-[#F0F5F2] dark:bg-[#12281E] border border-[#D5E6DC] dark:border-[#1E4130] text-[#0B3322] dark:text-[#EEFAF3] font-medium focus:outline-none focus:border-[#088647]"
                >
                  <option value="ALL">All Purposes</option>
                  <option value="DELIVERY_DISPATCH">DELIVERY_DISPATCH</option>
                  <option value="LIVE_ORDER_TRACKING">LIVE_ORDER_TRACKING</option>
                  <option value="WORKER_AVAILABILITY">WORKER_AVAILABILITY</option>
                </select>

                <label className="flex items-center gap-2 text-[#517663] dark:text-[#88B8A0] font-semibold cursor-pointer ml-3">
                  <input
                    type="checkbox"
                    checked={includeRevoked}
                    onChange={e => setIncludeRevoked(e.target.checked)}
                    className="accent-[#088647] rounded w-4 h-4"
                  />
                  <span>Show Revoked Records</span>
                </label>
              </div>

              <button
                onClick={() => fetchRecords()}
                disabled={loading}
                className="px-4 py-2 rounded-xl bg-[#F0F5F2] dark:bg-[#12281E] border border-[#D5E6DC] dark:border-[#1E4130] text-[#0B3322] dark:text-[#EEFAF3] hover:bg-[#E3EDE6] dark:hover:bg-[#163828] font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>Reload Records</span>
              </button>
            </div>

            {/* Table */}
            <div className="overflow-x-auto">
              {loading && records.length === 0 ? (
                <div className="py-16 text-center text-xs text-[#6B8B7B] dark:text-[#88B8A0] flex items-center justify-center gap-2">
                  <RefreshCw className="w-4 h-4 animate-spin text-[#088647]" />
                  <span>Loading consented GPS records...</span>
                </div>
              ) : error ? (
                <div className="p-6 text-center text-xs text-rose-600 dark:text-rose-400">
                  {error}
                </div>
              ) : records.length === 0 ? (
                <div className="py-16 text-center text-xs text-[#6B8B7B] dark:text-[#88B8A0]">
                  No location records found. When workers share their GPS with browser consent, records will display here.
                </div>
              ) : (
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-[#F0F5F2] dark:bg-[#12281E] text-[#517663] dark:text-[#88B8A0] uppercase text-[10px] font-bold tracking-wider border-b border-[#E3EDE6] dark:border-[#1E4130]">
                    <tr>
                      <th className="py-3.5 px-6">User / Worker</th>
                      <th className="py-3.5 px-6">Coordinates & Accuracy</th>
                      <th className="py-3.5 px-6">Consent Metadata</th>
                      <th className="py-3.5 px-6">Captured At</th>
                      <th className="py-3.5 px-6">Status</th>
                      <th className="py-3.5 px-6 text-right">Privacy Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E3EDE6] dark:divide-[#1E4130]">
                    {records.slice((page - 1) * pageSize, page * pageSize).map(rec => (
                      <tr key={rec.id} className="hover:bg-[#F9FCFA] dark:hover:bg-[#163828]/40 transition-colors">
                        <td className="py-4 px-6">
                          <div className="font-bold text-[#0B3322] dark:text-[#EEFAF3] text-sm">
                            {rec.user?.fullName || (rec.user as any)?.name || 'Unknown User'}
                          </div>
                          <div className="text-[11px] text-[#6B8B7B] dark:text-[#88B8A0] flex items-center gap-2 mt-0.5">
                            <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-bold">
                              {rec.user.role}
                            </span>
                            {(rec.user as any)?.phone && (
                              <span>{(rec.user as any).phone}</span>
                            )}
                          </div>
                        </td>

                        <td className="py-4 px-6">
                          <div className="font-mono font-bold text-[#0B3322] dark:text-[#EEFAF3] flex items-center gap-1.5">
                            <MapPin className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            <span>
                              {rec.coordinates.latitude.toFixed(6)}, {rec.coordinates.longitude.toFixed(6)}
                            </span>
                          </div>
                          <div className="text-[11px] text-[#6B8B7B] dark:text-[#88B8A0] mt-1">
                            Reported Accuracy:{' '}
                            <span className="font-bold text-emerald-700 dark:text-emerald-300">
                              {rec.coordinates.accuracy ? `± ${Math.round(rec.coordinates.accuracy)} meters` : 'Standard'}
                            </span>
                          </div>
                        </td>

                        <td className="py-4 px-6">
                          <div className="font-bold text-[#0B3322] dark:text-[#EEFAF3]">
                            {rec.consent.purpose}
                          </div>
                          <div className="text-[11px] text-[#6B8B7B] dark:text-[#88B8A0] mt-0.5">
                            Consent v{rec.consent.version} • Granted: {rec.consent.granted ? 'Yes' : 'No'}
                          </div>
                        </td>

                        <td className="py-4 px-6 text-[#517663] dark:text-[#88B8A0]">
                          <div className="flex items-center gap-1 font-medium">
                            <Clock className="w-3.5 h-3.5" />
                            <span>{new Date(rec.capturedAt).toLocaleTimeString()}</span>
                          </div>
                          <div className="text-[10px] text-slate-400 mt-0.5">
                            {new Date(rec.capturedAt).toLocaleDateString()}
                          </div>
                        </td>

                        <td className="py-4 px-6">
                          {rec.consent?.isRevoked ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                              Consent Revoked
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Active Consented
                            </span>
                          )}
                        </td>

                        <td className="py-4 px-6 text-right">
                          <button
                            onClick={() => setConfirmDeleteId(rec.id)}
                            disabled={deletingId === rec.id}
                            title="Permanently purge record"
                            className="p-2 rounded-xl text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors cursor-pointer disabled:opacity-50"
                          >
                            {deletingId === rec.id ? (
                              <RefreshCw className="w-4 h-4 animate-spin" />
                            ) : (
                              <Trash2 className="w-4 h-4" />
                            )}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <PaginationBar
              page={page}
              totalPages={Math.max(1, Math.ceil(records.length / pageSize))}
              totalItems={records.length}
              pageSize={pageSize}
              loading={loading}
              itemLabel="location records"
              onPageChange={setPage}
              onPageSizeChange={(nextSize) => {
                setPage(1);
                setPageSize(nextSize);
              }}
            />
          </div>
        )}
      </div>

      <ActionDialogModal
        open={Boolean(confirmDeleteId)}
        mode="confirm"
        danger
        title="Purge GPS Location Record"
        description="Permanent Privacy Deletion: Are you sure you want to permanently purge this location record from the database?"
        confirmLabel="Purge Record"
        loading={Boolean(deletingId)}
        onConfirm={confirmDelete}
        onClose={() => setConfirmDeleteId(null)}
      />
    </div>
  );
}
