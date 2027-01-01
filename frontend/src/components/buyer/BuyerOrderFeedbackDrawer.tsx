'use client';

import React from 'react';
import Link from 'next/link';
import { ExternalLink, Loader2, Star } from 'lucide-react';
import { SlideOverDrawer } from '@/components/ui/SlideOverDrawer';
import type { OrderRatingEligibilityResponse } from '@/lib/ratingApi';
import type { RatingModalTarget } from '@/components/ratings/RatingSubmissionForm';
import type { ReportTargetPayload } from '@/components/moderation/ReportDialog';

interface BuyerOrderFeedbackDrawerProps {
  open: boolean;
  loading: boolean;
  eligibility: OrderRatingEligibilityResponse | null;
  onClose: () => void;
  onRateTarget: (target: RatingModalTarget) => void;
  onReportTarget: (target: ReportTargetPayload) => void;
}

/** Slide-over drawer for rating order farmers/delivery workers and submitting confidential reports. */
export default function BuyerOrderFeedbackDrawer({
  open,
  loading,
  eligibility,
  onClose,
  onRateTarget,
  onReportTarget,
}: BuyerOrderFeedbackDrawerProps) {
  return (
    <SlideOverDrawer
      open={open}
      onClose={onClose}
      maxWidthClass="max-w-lg"
      icon={<Star className="w-5 h-5 text-amber-500" />}
      title="Order Feedback, Ratings & Safety"
      subtitle="Rate your farmer and delivery worker separately after delivery, or submit a private report."
    >
      {loading ? (
        <div className="py-8 flex items-center justify-center gap-2 text-xs text-[#517663]">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Checking rating &amp; report eligibility...</span>
        </div>
      ) : !eligibility ? (
        <p className="text-xs text-rose-600 py-4 text-center">
          Unable to load participants for this order right now.
        </p>
      ) : (
        <div className="space-y-4">
          {!eligibility.orderCompleted && (
            <div className="rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-300">
              You can submit star ratings after your order is delivered. Private safety reports remain available anytime.
            </div>
          )}

          <div className="space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wide text-[#517663] dark:text-[#88B8A0]">
              Farmers in this Order
            </div>
            {eligibility.farmers.map((f) => (
              <div
                key={f.userId}
                className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl border border-[#E5EDE7] dark:border-[#132A20] bg-[#FAFDFB] dark:bg-[#11241B]"
              >
                <div className="min-w-0">
                  <Link
                    href={`/farmers/${encodeURIComponent(f.userId)}`}
                    className="text-xs font-bold text-[#1E2923] dark:text-white hover:text-emerald-700 hover:underline"
                  >
                    {f.farmName}
                  </Link>
                  <div className="text-[11px] text-[#517663] dark:text-[#88B8A0]">
                    {f.fullName}
                    {f.existingRating && ` • Rated ${f.existingRating.rating}★`}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {eligibility.orderCompleted && (
                    <button
                      type="button"
                      onClick={() =>
                        onRateTarget({
                          orderId: eligibility.orderId,
                          targetUserId: f.userId,
                          targetRole: 'FARMER',
                          targetName: f.farmName,
                          listingId: f.primaryListingId,
                          existingRating: f.existingRating,
                        })
                      }
                      className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer"
                    >
                      {f.existingRating ? 'Edit Rating' : 'Rate Farmer'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      onReportTarget({
                        targetType: 'FARMER',
                        targetId: f.userId,
                        targetLabel: f.farmName,
                        relatedOrderId: eligibility.orderId,
                      })
                    }
                    className="px-2.5 py-1.5 rounded-lg border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 text-xs font-semibold hover:bg-amber-50 cursor-pointer"
                  >
                    Report
                  </button>
                </div>
              </div>
            ))}
          </div>

          {eligibility.deliveryWorker && (
            <div className="space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wide text-[#517663] dark:text-[#88B8A0]">
                Assigned Delivery Worker
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl border border-[#E5EDE7] dark:border-[#132A20] bg-[#FAFDFB] dark:bg-[#11241B]">
                <div className="min-w-0">
                  <Link
                    href={`/workers/${encodeURIComponent(eligibility.deliveryWorker.userId)}`}
                    className="text-xs font-bold text-[#1E2923] dark:text-white hover:text-emerald-700 hover:underline inline-flex items-center gap-1"
                  >
                    <span>{eligibility.deliveryWorker.fullName}</span>
                    <ExternalLink className="w-3 h-3" />
                  </Link>
                  <div className="text-[11px] text-[#517663] dark:text-[#88B8A0]">
                    {eligibility.deliveryWorker.vehicleType?.replace(/_/g, ' ') || 'Delivery Courier'}
                    {eligibility.deliveryWorker.existingRating &&
                      ` • Rated ${eligibility.deliveryWorker.existingRating.rating}★`}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {eligibility.deliveryWorker.deliveryCompleted && (
                    <button
                      type="button"
                      onClick={() =>
                        onRateTarget({
                          orderId: eligibility.orderId,
                          targetUserId: eligibility.deliveryWorker!.userId,
                          targetRole: 'DELIVERY_WORKER',
                          targetName: eligibility.deliveryWorker!.fullName,
                          existingRating: eligibility.deliveryWorker!.existingRating,
                        })
                      }
                      className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer"
                    >
                      {eligibility.deliveryWorker.existingRating ? 'Edit Rating' : 'Rate Driver'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      onReportTarget({
                        targetType: 'DELIVERY_WORKER',
                        targetId: eligibility.deliveryWorker!.userId,
                        targetLabel: eligibility.deliveryWorker!.fullName,
                        relatedOrderId: eligibility.orderId,
                      })
                    }
                    className="px-2.5 py-1.5 rounded-lg border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 text-xs font-semibold hover:bg-amber-50 cursor-pointer"
                  >
                    Report
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </SlideOverDrawer>
  );
}
