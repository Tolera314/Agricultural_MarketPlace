'use client';

import React, { useState, useEffect } from 'react';
import { Truck, KeyRound, MapPin, CreditCard, Star, Flag, Scale, Store } from 'lucide-react';
import { PaginationBar } from '@/components/ui/PaginationBar';

export interface BuyerOrdersTabProps {
  orders: any[];
  isRetryingPayment: boolean;
  onRetryChapaOrder: (orderId: string) => void;
  onTrackOrder: (orderId: string) => void;
  onOpenFeedbackModal: (orderId: string) => void;
  onOpenVerifyDeliveryModal: (order: any) => void;
  onCancelOrder: (order: any) => void;
}

function getStatusBadgeClass(status: string): string {
  switch (status) {
    case 'DELIVERED':
      return 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400';
    case 'IN_TRANSIT':
      return 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-400';
    case 'CANCELLED':
    case 'REFUNDED':
      return 'bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-400';
    case 'PARTIALLY_DELIVERED':
      return 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-400';
    default:
      return 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400';
  }
}

export default function BuyerOrdersTab({
  orders,
  isRetryingPayment,
  onRetryChapaOrder,
  onTrackOrder,
  onOpenFeedbackModal,
  onOpenVerifyDeliveryModal,
  onCancelOrder,
}: BuyerOrdersTabProps) {
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 10;

  useEffect(() => {
    const maxPage = Math.max(1, Math.ceil(orders.length / PAGE_SIZE));
    if (page > maxPage) setPage(1);
  }, [orders.length, page]);

  const paginatedOrders = orders.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-display font-bold text-[#1E2923] dark:text-white">
            Order History & Deliveries
          </h2>
          <p className="text-xs text-[#517663] dark:text-[#88B8A0]">
            Real-time status progression, delivery tracking, and per-farm fulfillment records
          </p>
        </div>
      </div>

      <div className="space-y-4">
        {paginatedOrders.map((order) => {
          const isMultiFarmer =
            Boolean(order.isParentOrder) &&
            Array.isArray(order.childOrders) &&
            order.childOrders.length > 0;

          return (
            <div
              key={order.id}
              className="bg-white dark:bg-[#0D221A] rounded-2xl border border-[#E5EDE7] dark:border-[#132A20] p-5 shadow-xs space-y-4"
            >
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 pb-3 border-b border-[#E5EDE7] dark:border-[#132A20]">
                <div>
                  <div className="font-bold text-sm text-[#1E2923] dark:text-white flex items-center gap-2 flex-wrap">
                    <span>Order {order.orderNumber}</span>
                    {isMultiFarmer && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 inline-flex items-center gap-1">
                        <Store className="w-3 h-3" />
                        {order.childOrders.length} Farms (Split Fulfillment)
                      </span>
                    )}
                    {(order.fulfillmentType === 'INTERCITY_BULK' ||
                      order.fulfillmentType === 'INTERCITY_CONSOLIDATED' ||
                      order.tradeType === 'INTERCITY') && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-800 flex items-center gap-1">
                        <Truck className="w-3 h-3" />
                        {order.fulfillmentType === 'INTERCITY_CONSOLIDATED' ? 'INTERCITY CONSOLIDATED' : 'INTERCITY BULK'}
                      </span>
                    )}
                    {order.requiresDelivery === false && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200 dark:border-amber-800 inline-flex items-center gap-1">
                        <Store className="w-3 h-3" />
                        Self-Pickup
                      </span>
                    )}
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${getStatusBadgeClass(order.status)}`}
                    >
                      {order.status}
                    </span>
                  </div>
                  <div className="text-xs text-[#7A9988] mt-0.5">
                    Placed on {new Date(order.createdAt).toLocaleString()}
                  </div>
                </div>

                <div className="text-right">
                  <div className="text-base font-bold text-[#075C3B] dark:text-[#34D399]">
                    ETB {order.totalAmount?.toLocaleString()}
                  </div>
                  <div className="text-[10px] text-[#7A9988]">
                    Method: {order.paymentMethod} • {order.paymentStatus}
                  </div>
                </div>
              </div>

              {isMultiFarmer ? (
                <div className="space-y-3">
                  {order.childOrders.map((child: any, idx: number) => (
                    <div
                      key={child.id}
                      className="rounded-xl border border-[#E5EDE7] dark:border-[#1A382B] bg-[#F8FBF9] dark:bg-[#091A13] p-4 space-y-3"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-bold text-[#1E2923] dark:text-white">
                            Shipment {idx + 1}: {child.farmerName || 'Partner Farm'}
                          </span>
                          <span className="font-mono text-[11px] text-[#517663] dark:text-[#88B8A0]">
                            ({child.orderNumber})
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${getStatusBadgeClass(child.status)}`}
                          >
                            {child.status}
                          </span>
                        </div>
                        <div className="text-xs font-bold text-[#075C3B] dark:text-[#34D399]">
                          ETB {Number(child.totalAmount || 0).toLocaleString()}
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        {child.items?.map((item: any) => (
                          <div key={item.id} className="flex items-center justify-between text-xs">
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-[#1E2923] dark:text-white">
                                {item.productName}
                              </span>
                              <span className="text-[#7A9988]">
                                x {item.quantity} {item.unit}
                              </span>
                            </div>
                            <div className="font-bold text-[#1E2923] dark:text-white">
                              ETB {item.subtotal?.toLocaleString()}
                            </div>
                          </div>
                        ))}
                      </div>

                      {child.deliveryOtp && (
                        <div className="flex items-center justify-between p-2.5 bg-emerald-50 dark:bg-emerald-950/40 rounded-lg border border-emerald-200 dark:border-emerald-800 text-xs">
                          <div className="flex items-center gap-2">
                            <KeyRound className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            <span>
                              <span className="font-bold text-[#1E2923] dark:text-white">Delivery PIN:</span>{' '}
                              <span className="font-mono font-black tracking-widest text-[#075C3B] dark:text-[#34D399]">
                                {child.deliveryOtp}
                              </span>
                            </span>
                          </div>
                          <span className="text-[10px] text-[#517663] dark:text-[#88B8A0]">
                            Share on handover
                          </span>
                        </div>
                      )}

                      <div className="flex items-center justify-between gap-2 flex-wrap pt-1 border-t border-[#E5EDE7] dark:border-[#132A20]">
                        <span className="text-[11px] text-[#517663] dark:text-[#88B8A0]">
                          {child.deliveryJob?.estimatedDeliveryTime || 'Preparing farm dispatch'}
                        </span>
                        <div className="flex items-center gap-2 flex-wrap">
                          <button
                            onClick={() => onTrackOrder(child.id)}
                            className="px-3 py-1 rounded-lg bg-[#EBF2EE] dark:bg-[#11241B] hover:bg-[#075C3B] hover:text-white text-[#075C3B] dark:text-[#34D399] font-bold text-[11px] transition-colors cursor-pointer"
                          >
                            Track Farm Order
                          </button>

                          {(child.status === 'DELIVERED' || child.status === 'PARTIALLY_DELIVERED') && (
                            <button
                              type="button"
                              onClick={() => onOpenFeedbackModal(child.id)}
                              className="px-3 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 font-bold text-[11px] transition-colors cursor-pointer inline-flex items-center gap-1"
                            >
                              <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                              <span>Rate</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => onOpenFeedbackModal(child.id)}
                            className="px-2.5 py-1 rounded-lg border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-300 font-semibold text-[11px] transition-colors cursor-pointer inline-flex items-center gap-1"
                          >
                            <Flag className="w-3 h-3" />
                            <span>Report</span>
                          </button>

                          {(order.tradeType === 'INTERCITY' ||
                            order.fulfillmentType === 'INTERCITY_BULK' ||
                            order.fulfillmentType === 'INTERCITY_CONSOLIDATED') &&
                            !['CANCELLED', 'DELIVERED', 'PARTIALLY_DELIVERED', 'DISPUTED', 'PENDING_APPROVAL', 'PENDING_PAYMENT', 'REFUNDED'].includes(child.status) && (
                            <button
                              onClick={() => onOpenVerifyDeliveryModal(child)}
                              className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] transition-colors cursor-pointer inline-flex items-center gap-1"
                            >
                              <Scale className="w-3 h-3" />
                              Verify Scale Weight
                            </button>
                          )}

                          {['PENDING_APPROVAL', 'PENDING_PAYMENT', 'APPROVED', 'CONFIRMED', 'PREPARING', 'READY_FOR_PICKUP'].includes(child.status) && (
                            <button
                              onClick={() => onCancelOrder(child)}
                              className="px-3 py-1 rounded-lg border border-red-300 text-red-600 hover:bg-red-50 text-[11px] font-semibold transition-colors cursor-pointer"
                            >
                              Cancel Farm Order
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <>
                  <div className="space-y-2">
                    {order.items?.map((item: any) => (
                      <div key={item.id} className="flex items-center justify-between text-xs">
                        <div className="flex items-center gap-2.5">
                          <span className="font-semibold text-[#1E2923] dark:text-white">
                            {item.productName}
                          </span>
                          <span className="text-[#7A9988]">
                            x {item.quantity} {item.unit}
                          </span>
                        </div>
                        <div className="font-bold text-[#1E2923] dark:text-white">
                          ETB {item.subtotal?.toLocaleString()} (ETB {item.agreedUnitPrice}/{item.unit})
                        </div>
                      </div>
                    ))}
                  </div>

                  {order.deliveryOtp && (
                    <div className="flex items-center justify-between p-3 bg-emerald-50 dark:bg-emerald-950/40 rounded-xl border border-emerald-200 dark:border-emerald-800 text-xs">
                      <div className="flex items-center gap-2">
                        <KeyRound className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        <div>
                          <span className="font-bold text-[#1E2923] dark:text-white">Secure Delivery PIN:</span>{' '}
                          <span className="font-mono font-black text-sm tracking-widest text-[#075C3B] dark:text-[#34D399] ml-1">
                            {order.deliveryOtp}
                          </span>
                        </div>
                      </div>
                      <span className="text-[10px] font-medium text-[#517663] dark:text-[#88B8A0]">
                        {order.tradeType === 'INTERCITY'
                          ? 'Provide to truck driver upon scale weight confirmation'
                          : 'Share this OTP with your local courier at delivery handover'}
                      </span>
                    </div>
                  )}
                </>
              )}

              {(order.transportFee > 0 || order.loadingFee > 0) && (
                <div className="flex flex-wrap items-center gap-4 text-[11px] text-[#517663] dark:text-[#88B8A0] bg-gray-50 dark:bg-[#11241B] p-2.5 rounded-xl border border-gray-100 dark:border-white/5">
                  <span className="font-semibold">Logistics Allocation:</span>
                  <span>Transport: ETB {order.transportFee?.toLocaleString()}</span>
                  {order.loadingFee > 0 && <span>Loading/Handling: ETB {order.loadingFee?.toLocaleString()}</span>}
                </div>
              )}

              <div className="pt-3 border-t border-[#E5EDE7] dark:border-[#132A20] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-1.5 text-[#517663] dark:text-[#88B8A0]">
                  <MapPin className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate max-w-sm">{order.deliveryAddress}</span>
                </div>

                <div className="flex items-center gap-2 self-stretch sm:self-auto flex-wrap">
                  {order.paymentStatus !== 'COMPLETED' &&
                    order.paymentStatus !== 'PAID' &&
                    ['PENDING_PAYMENT', 'APPROVED', 'CONFIRMED'].includes(order.status) &&
                    order.paymentMethod !== 'CASH_ON_DELIVERY' && (
                    <button
                      onClick={() => onRetryChapaOrder(order.id)}
                      disabled={isRetryingPayment}
                      className="px-3.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white font-bold text-xs transition-colors cursor-pointer flex items-center gap-1.5 shadow-xs"
                    >
                      <CreditCard className="w-3.5 h-3.5" />
                      <span>
                        {['FAILED', 'EXPIRED', 'CANCELLED'].includes(order.paymentStatus)
                          ? 'Retry Payment'
                          : 'Complete Payment'}
                      </span>
                    </button>
                  )}

                  {!isMultiFarmer && (
                    <>
                      <button
                        onClick={() => onTrackOrder(order.id)}
                        className="px-3.5 py-1.5 rounded-xl bg-[#EBF2EE] dark:bg-[#11241B] hover:bg-[#075C3B] hover:text-white text-[#075C3B] dark:text-[#34D399] font-bold text-xs transition-colors cursor-pointer"
                      >
                        Track Delivery
                      </button>

                      {(order.status === 'DELIVERED' || order.status === 'PARTIALLY_DELIVERED') && (
                        <button
                          type="button"
                          onClick={() => onOpenFeedbackModal(order.id)}
                          className="px-3.5 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 font-bold text-xs transition-colors cursor-pointer inline-flex items-center gap-1"
                        >
                          <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                          <span>Rate Order</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => onOpenFeedbackModal(order.id)}
                        className="px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-300 font-semibold text-xs transition-colors cursor-pointer inline-flex items-center gap-1"
                      >
                        <Flag className="w-3 h-3" />
                        <span>Report</span>
                      </button>

                      {(order.tradeType === 'INTERCITY' ||
                        order.fulfillmentType === 'INTERCITY_BULK' ||
                        order.fulfillmentType === 'INTERCITY_CONSOLIDATED') &&
                        !['CANCELLED', 'DELIVERED', 'PARTIALLY_DELIVERED', 'DISPUTED', 'PENDING_APPROVAL', 'PENDING_PAYMENT', 'REFUNDED'].includes(order.status) && (
                        <button
                          onClick={() => onOpenVerifyDeliveryModal(order)}
                          className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs transition-colors cursor-pointer flex items-center gap-1.5"
                        >
                          <Scale className="w-3.5 h-3.5" />
                          Verify Scale Weight
                        </button>
                      )}
                    </>
                  )}

                  {['PENDING_APPROVAL', 'PENDING_PAYMENT', 'APPROVED', 'CONFIRMED', 'PREPARING', 'READY_FOR_PICKUP'].includes(order.status) && (
                    <button
                      onClick={() => onCancelOrder(order)}
                      className="px-3.5 py-1.5 rounded-xl border border-red-300 text-red-600 hover:bg-red-50 text-xs font-semibold transition-colors cursor-pointer"
                    >
                      {isMultiFarmer ? 'Cancel All Farms' : 'Cancel'}
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="bg-white dark:bg-[#0D221A] rounded-2xl border border-[#E5EDE7] dark:border-[#132A20] overflow-hidden">
        <PaginationBar
          page={page}
          totalPages={Math.max(1, Math.ceil(orders.length / PAGE_SIZE))}
          totalItems={orders.length}
          pageSize={PAGE_SIZE}
          itemLabel="orders"
          onPageChange={setPage}
        />
      </div>
    </div>
  );
}
