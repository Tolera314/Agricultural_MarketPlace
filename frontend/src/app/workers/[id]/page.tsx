'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  ArrowLeft,
  ShieldCheck,
  Truck,
  MapPin,
  Flag,
  CheckCircle2,
  AlertCircle,
  Loader2,
} from 'lucide-react';
import { Header, Footer } from '@/components/layout';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { useAuth } from '@/context/AuthContext';
import { ratingApi, type WorkerPublicRatingsResponse } from '@/lib/ratingApi';
import { RatingSummary } from '@/components/ratings/RatingSummary';
import { RatingDistribution } from '@/components/ratings/RatingDistribution';
import { RatingReviewList } from '@/components/ratings/RatingReviewList';
import { ReportDialog } from '@/components/moderation/ReportDialog';

export default function WorkerPublicReputationPage() {
  const params = useParams();
  const workerId = (params?.id as string) || '';
  const { user, isAuthenticated } = useAuth();

  const [data, setData] = useState<WorkerPublicRatingsResponse | null>(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reportOpen, setReportOpen] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      if (!workerId) return;
      setLoading(true);
      setError(null);
      try {
        const res = await ratingApi.getWorkerRatings(workerId, page, 10);
        if (active) setData(res);
      } catch (err: any) {
        if (active) {
          setData(null);
          setError(err?.message || 'Delivery worker profile could not be loaded.');
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [workerId, page]);

  return (
    <div className="min-h-screen bg-[#FAF8F5] dark:bg-[#0B1512] text-[#252B26] dark:text-[#E8F7EE] flex flex-col">
      <Header />
      <div className="h-16 sm:h-20 shrink-0" aria-hidden="true" />

      <main className="flex-1 max-w-5xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        <Link
          href="/dashboard/buyer"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#638275] hover:text-[#11382B] dark:text-[#7A9C8D] dark:hover:text-[#EDF7F1]"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Marketplace
        </Link>

        {loading && !data ? (
          <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#11221C] p-12 flex flex-col items-center justify-center gap-2">
            <Loader2 className="h-7 w-7 animate-spin text-emerald-600" />
            <p className="text-xs text-zinc-500">Loading delivery worker reputation...</p>
          </div>
        ) : error || !data ? (
          <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#11221C] p-10 text-center space-y-3">
            <AlertCircle className="h-9 w-9 mx-auto text-amber-600" />
            <h1 className="text-lg font-bold text-[#11382B] dark:text-[#EDF7F1]">
              Delivery Worker Not Found
            </h1>
            <p className="text-xs text-zinc-500">{error || 'Unable to locate this courier profile.'}</p>
          </div>
        ) : (
          <>
            {/* Privacy-safe Worker Reputation Card (No phone, email, earnings, or GPS) */}
            <section className="rounded-3xl border border-[#E2EAE5] dark:border-[#1E3A2F] bg-white dark:bg-[#11221C] p-6 sm:p-8 shadow-xs space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  <UserAvatar
                    src={data.worker.avatarUrl}
                    name={data.worker.fullName}
                    size="xl"
                    className="w-20 h-20 rounded-2xl shrink-0"
                  />
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h1 className="text-2xl font-extrabold text-[#11382B] dark:text-[#EDF7F1]">
                        {data.worker.fullName}
                      </h1>
                      {data.worker.isVerified && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 dark:bg-emerald-950/60 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 border border-emerald-200/60 dark:border-emerald-800">
                          <ShieldCheck className="w-3.5 h-3.5" />
                          Verified Delivery Partner
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-xs text-zinc-600 dark:text-zinc-400">
                      <span className="inline-flex items-center gap-1">
                        <Truck className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                        {data.worker.vehicleType.replace(/_/g, ' ')}
                      </span>
                      <span>•</span>
                      <span className="inline-flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                        {data.worker.completedDeliveries} completed{' '}
                        {data.worker.completedDeliveries === 1 ? 'delivery' : 'deliveries'}
                      </span>
                      {data.worker.operatingCities?.length > 0 && (
                        <>
                          <span>•</span>
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                            {data.worker.operatingCities.join(', ')}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {isAuthenticated && user?.id !== data.worker.id && (
                  <button
                    type="button"
                    onClick={() => setReportOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-3.5 py-2 text-xs font-semibold text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50 self-start sm:self-auto"
                  >
                    <Flag className="w-3.5 h-3.5" />
                    Report Worker
                  </button>
                )}
              </div>

              <div className="pt-5 border-t border-zinc-100 dark:border-zinc-800 grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
                <RatingSummary summary={data.summary} label="Delivery Performance" />
                <RatingDistribution
                  distribution={data.summary.distribution}
                  totalReviews={data.summary.totalReviews}
                />
              </div>
            </section>

            <section className="space-y-3">
              <h2 className="text-lg font-bold text-[#11382B] dark:text-[#EDF7F1]">
                Verified Delivery Reviews
              </h2>
              <RatingReviewList
                reviews={data.reviews}
                page={data.page}
                totalPages={data.totalPages}
                onPageChange={(next) => setPage(next)}
                loading={loading}
                emptyMessage="No delivery reviews have been published yet."
              />
            </section>
          </>
        )}
      </main>

      <Footer />

      <ReportDialog
        open={reportOpen}
        target={
          data?.worker
            ? {
                targetType: 'DELIVERY_WORKER',
                targetId: data.worker.id,
                targetLabel: `${data.worker.fullName} (Delivery Partner)`,
              }
            : null
        }
        onClose={() => setReportOpen(false)}
      />
    </div>
  );
}
