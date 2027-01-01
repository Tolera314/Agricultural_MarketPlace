'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  ClipboardList,
  Search,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Eye,
  MapPin,
  Truck,
  CreditCard,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import { adminApi, PaginationMeta } from '@/lib/adminApi';
import { ActionDialogModal } from '@/components/ui/ActionDialogModal';
import { PaginationBar } from '@/components/ui/PaginationBar';
import { SlideOverDrawer } from '@/components/ui/SlideOverDrawer';
import { UrlSearchParamSync } from '@/components/ui/UrlSearchParamSync';

export default function AdminOrdersPage() {
  const [orders, setOrders] = useState<any[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>({ total: 0, page: 1, limit: 20, totalPages: 1 });
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [tradeTypeFilter, setTradeTypeFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('');
  const [selectedOrder, setSelectedOrder] = useState<any | null>(null);
  const [nextStatusInput, setNextStatusInput] = useState('');
  const [statusReasonInput, setStatusReasonInput] = useState('');
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [cancelOrderId, setCancelOrderId] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [refundOrderTarget, setRefundOrderTarget] = useState<any | null>(null);
  const [refundAmount, setRefundAmount] = useState('');
  const [refundReason, setRefundReason] = useState('');
  const [refunding, setRefunding] = useState(false);

  const fetchOrders = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await adminApi.getOrdersPaginated({
        search: search || undefined,
        tradeType: tradeTypeFilter !== 'ALL' ? tradeTypeFilter : undefined,
        status: statusFilter || undefined,
        page,
        limit,
      });
      setOrders(res.items || []);
      setMeta(res.meta);
    } catch (err: any) {
      setLoadError(err?.message || 'Failed to load marketplace orders.');
    } finally {
      setLoading(false);
    }
  }, [search, tradeTypeFilter, statusFilter, page, limit]);

  useEffect(() => {
    fetchOrders();
  }, [fetchOrders]);

  const openRefundModal = (order: any) => {
    setErrorMessage(null);
    setRefundOrderTarget(order);
    setRefundAmount(order?.totalAmount != null ? String(order.totalAmount) : '');
    setRefundReason('Administrative refund / dispute settlement');
  };

  const confirmRefundOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refundOrderTarget) return;
    const parsedAmount = Number(refundAmount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0 || parsedAmount > Number(refundOrderTarget.totalAmount)) {
      setErrorMessage('Enter a valid refund amount greater than 0 and within the order total.');
      return;
    }
    if (!refundReason.trim()) {
      setErrorMessage('A refund reason is required.');
      return;
    }
    setRefunding(true);
    setErrorMessage(null);
    try {
      await adminApi.refundOrder(refundOrderTarget.id, {
        amount: parsedAmount,
        reason: refundReason.trim(),
      });
      setRefundOrderTarget(null);
      setActionMessage('Refund recorded with administrative audit entry.');
      setTimeout(() => setActionMessage(null), 3500);
      fetchOrders();
      if (selectedOrder && selectedOrder.id === refundOrderTarget.id) {
        const refreshed = await adminApi.getOrderById(refundOrderTarget.id).catch(() => null);
        if (refreshed) setSelectedOrder(refreshed);
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to record refund.');
    } finally {
      setRefunding(false);
    }
  };

  const handleInspect = async (orderId: string) => {
    setErrorMessage(null);
    try {
      const details = await adminApi.getOrderById(orderId);
      setSelectedOrder(details);
      const firstAllowed = Array.isArray(details?.allowedNextStatuses) ? details.allowedNextStatuses[0] || '' : '';
      setNextStatusInput(firstAllowed);
      setStatusReasonInput('');
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to fetch order details.');
    }
  };

  const handleDetailStatusTransition = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrder || !nextStatusInput || updatingStatus) return;
    setUpdatingStatus(true);
    setErrorMessage(null);
    try {
      await adminApi.updateOrderStatus(
        selectedOrder.id,
        nextStatusInput,
        statusReasonInput.trim() || `Administrative transition to ${nextStatusInput}`
      );
      setActionMessage(`Order updated to ${nextStatusInput}.`);
      setTimeout(() => setActionMessage(null), 3000);
      setStatusReasonInput('');
      await fetchOrders();
      const refreshed = await adminApi.getOrderById(selectedOrder.id).catch(() => null);
      if (refreshed) {
        setSelectedOrder(refreshed);
        setNextStatusInput(refreshed?.allowedNextStatuses?.[0] || '');
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to update order status.');
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleCancelOrder = (orderId: string) => {
    setErrorMessage(null);
    setCancelOrderId(orderId);
  };

  const confirmCancelOrder = async (reason: string) => {
    if (!cancelOrderId) return;
    const orderId = cancelOrderId;
    setCancelling(true);
    setErrorMessage(null);
    try {
      await adminApi.updateOrderStatus(orderId, 'CANCELLED', reason);
      setCancelOrderId(null);
      setActionMessage('Order marked as CANCELLED with audit record.');
      setTimeout(() => setActionMessage(null), 3000);
      fetchOrders();
      if (selectedOrder && selectedOrder.id === orderId) {
        setSelectedOrder({ ...selectedOrder, status: 'CANCELLED' });
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to cancel order.');
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#142E24] dark:text-[#E6F0EB] font-display">
            Orders Lifecycle Management
          </h1>
          <p className="text-sm font-medium text-gray-500 dark:text-gray-400 mt-0.5">
            Audit purchases, agreed-price snapshots, local vs intercity trade, and fulfillment states.
          </p>
        </div>

        <button
          onClick={fetchOrders}
          className="flex items-center gap-2 px-4 py-2 bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-xl text-xs font-semibold text-[#142E24] dark:text-[#E2EAE5] hover:border-[#10B981] transition-all"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh</span>
        </button>
      </div>

      {actionMessage && (
        <div className="p-3.5 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold text-emerald-800 dark:text-emerald-300 rounded-xl flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          <span>{actionMessage}</span>
        </div>
      )}

      {loadError && (
        <div className="p-3.5 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-800 dark:text-rose-300 rounded-xl flex items-center justify-between gap-2">
          <span>{loadError}</span>
          <button type="button" onClick={fetchOrders} className="underline cursor-pointer">
            Retry
          </button>
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="flex-1 relative">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            placeholder="Search by order ID, buyer name, phone, or address..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            className="w-full pl-10 pr-4 py-2 text-xs bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-xl text-[#142E24] dark:text-[#E2EAE5] focus:outline-none focus:border-[#10B981]"
          />
        </div>

        <select
          value={tradeTypeFilter}
          onChange={(e) => {
            setTradeTypeFilter(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 text-xs bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-xl text-[#142E24] dark:text-[#E2EAE5] focus:outline-none focus:border-[#10B981]"
        >
          <option value="ALL">All Trade Types</option>
          <option value="LOCAL">Local Orders</option>
          <option value="INTERCITY">Intercity Trade</option>
        </select>

        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 text-xs bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-xl text-[#142E24] dark:text-[#E2EAE5] focus:outline-none focus:border-[#10B981]"
        >
          <option value="">All Statuses</option>
          <option value="DRAFT">Draft</option>
          <option value="PENDING_PAYMENT">Pending Payment</option>
          <option value="PENDING_APPROVAL">Pending Approval</option>
          <option value="APPROVED">Approved</option>
          <option value="CONFIRMED">Confirmed</option>
          <option value="PREPARING">Preparing</option>
          <option value="READY_FOR_PICKUP">Ready For Pickup</option>
          <option value="IN_TRANSIT">In Transit / Shipped</option>
          <option value="PARTIALLY_DELIVERED">Partially Delivered</option>
          <option value="DELIVERED">Delivered</option>
          <option value="DISPUTED">Disputed</option>
          <option value="CANCELLED">Cancelled</option>
          <option value="REFUNDED">Refunded</option>
        </select>
      </div>

      {/* Orders Table */}
      <div className="bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-gray-50/75 dark:bg-[#0C2A1E]/60 text-gray-500 dark:text-gray-400 font-semibold uppercase tracking-wider border-b border-[#E3EAE5] dark:border-[#163D2F]">
              <tr>
                <th className="px-5 py-3.5">Order ID & Trade</th>
                <th className="px-4 py-3.5">Buyer</th>
                <th className="px-4 py-3.5">Item Summary</th>
                <th className="px-4 py-3.5">Total (ETB)</th>
                <th className="px-4 py-3.5">Payment</th>
                <th className="px-4 py-3.5">Order Status</th>
                <th className="px-4 py-3.5">Assigned Worker</th>
                <th className="px-5 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-[#143427]">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-5 py-12 text-center text-gray-500">
                    Loading marketplace orders...
                  </td>
                </tr>
              ) : orders.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-5 py-12 text-center text-gray-500">
                    No orders found matching the filter criteria.
                  </td>
                </tr>
              ) : (
                orders.map((o) => (
                  <tr key={o.id} className="hover:bg-gray-50/50 dark:hover:bg-[#0E2F22]/30 transition-colors">
                    <td className="px-5 py-3.5">
                      <div className="font-bold text-[#142E24] dark:text-[#E2EAE5] font-mono">
                        #{o.id.slice(0, 8)}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            o.tradeType === 'INTERCITY'
                              ? 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300'
                              : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                          }`}
                        >
                          {o.tradeType}
                        </span>
                        {o.requiresDelivery === false && (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                            Self-Pickup
                          </span>
                        )}
                        {o.isParentOrder && o.childOrdersCount > 0 && (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-purple-100 text-purple-800 dark:bg-purple-950/60 dark:text-purple-300">
                            {o.childOrdersCount} farms
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="px-4 py-3.5">
                      <div className="font-semibold text-gray-800 dark:text-gray-200">{o.buyerName}</div>
                      <div className="text-[11px] text-gray-400">{o.buyerPhone}</div>
                    </td>

                    <td className="px-4 py-3.5 text-gray-700 dark:text-gray-300 max-w-xs truncate">
                      {o.itemSummary}
                    </td>

                    <td className="px-4 py-3.5 font-bold text-[#0A7A53] dark:text-[#34D399]">
                      ETB {o.totalAmount.toLocaleString()}
                    </td>

                    <td className="px-4 py-3.5">
                      <div className="font-medium text-gray-700 dark:text-gray-300 text-[11px]">
                        {o.paymentMethod.replace('_', ' ')}
                      </div>
                      <div
                        className={`text-[10px] font-bold ${
                          o.paymentStatus === 'COMPLETED'
                            ? 'text-emerald-600'
                            : o.paymentStatus === 'FAILED'
                            ? 'text-red-500'
                            : 'text-amber-500'
                        }`}
                      >
                        {o.paymentStatus}
                      </div>
                    </td>

                    <td className="px-4 py-3.5">
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300">
                        {o.status}
                      </span>
                    </td>

                    <td className="px-4 py-3.5 text-gray-600 dark:text-gray-400">
                      {o.requiresDelivery === false ? 'Customer Pickup' : o.assignedWorker || 'Unassigned'}
                    </td>

                    <td className="px-5 py-3.5 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleInspect(o.id)}
                          title="Inspect Order Details"
                          aria-label="Inspect Order Details"
                          className="p-2 rounded-lg bg-white dark:bg-[#0E2F22] border border-gray-200 dark:border-[#174A33] text-gray-700 dark:text-gray-200 hover:border-emerald-500 transition-all cursor-pointer"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        {o.paymentStatus === 'COMPLETED' && o.status !== 'REFUNDED' && (
                          <button
                            type="button"
                            onClick={() => openRefundModal(o)}
                            title="Record Refund"
                            aria-label="Record Refund"
                            className="p-2 rounded-lg border border-amber-200 dark:border-amber-900/50 text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/20 transition-all cursor-pointer"
                          >
                            <RotateCcw className="w-4 h-4" />
                          </button>
                        )}
                        {o.status !== 'CANCELLED' && o.status !== 'DELIVERED' && o.status !== 'REFUNDED' && (
                          <button
                            type="button"
                            onClick={() => handleCancelOrder(o.id)}
                            title="Cancel Order"
                            aria-label="Cancel Order"
                            className="p-2 rounded-lg border border-red-200 dark:border-red-900/50 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/20 transition-all cursor-pointer"
                          >
                            <XCircle className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <PaginationBar
          page={meta.page}
          totalPages={meta.totalPages}
          totalItems={meta.total}
          pageSize={meta.limit}
          loading={loading}
          itemLabel="orders"
          onPageChange={(next) => setPage(next)}
          onPageSizeChange={(nextSize) => {
            setPage(1);
            setLimit(nextSize);
          }}
        />
      </div>

      {/* Order Detail Slide-Over Drawer */}
      <SlideOverDrawer
        open={Boolean(selectedOrder)}
        onClose={() => setSelectedOrder(null)}
        maxWidthClass="max-w-2xl"
        icon={<ClipboardList className="w-5 h-5 text-emerald-600" />}
        title={selectedOrder ? `Order Details #${selectedOrder.id.slice(0, 8)}` : 'Order Details'}
        subtitle={
          selectedOrder
            ? `Created ${new Date(selectedOrder.createdAt).toLocaleString()} · Trade: ${selectedOrder.tradeType}`
            : undefined
        }
        footer={
          selectedOrder ? (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedOrder(null)}
                className="px-4 py-2 bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 font-semibold text-xs rounded-xl hover:bg-gray-200 transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          ) : undefined
        }
      >
        {selectedOrder && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs bg-white dark:bg-[#0E1C17] border border-[#E5EDE4] dark:border-[#1E3A2F] p-4 rounded-2xl">
              <div>
                <p className="text-gray-400 font-medium">Buyer Contact</p>
                <p className="font-bold text-gray-800 dark:text-gray-200 mt-0.5">{selectedOrder.buyer.fullName}</p>
                <p className="text-gray-600 dark:text-gray-400">{selectedOrder.buyer.phone}</p>
                {selectedOrder.buyer.email && (
                  <p className="text-gray-500 text-[11px]">{selectedOrder.buyer.email}</p>
                )}
              </div>
              <div>
                <p className="text-gray-400 font-medium">
                  {selectedOrder.requiresDelivery === false ? 'Fulfillment Mode (Customer Pickup)' : 'Delivery Destination'}
                </p>
                <p className="font-semibold text-gray-800 dark:text-gray-200 mt-0.5">{selectedOrder.deliveryAddress}</p>
                <p className="text-[11px] text-gray-500 mt-1">
                  Status: <span className="font-bold">{selectedOrder.status}</span> · Payment:{' '}
                  <span className="font-bold">{selectedOrder.paymentMethod}</span> ({selectedOrder.paymentStatus})
                </p>
                {selectedOrder.payment?.chapaTxRef && (
                  <p className="text-[11px] text-gray-500 font-mono">Ref: {selectedOrder.payment.chapaTxRef}</p>
                )}
              </div>
            </div>

            {Array.isArray(selectedOrder.allowedNextStatuses) && selectedOrder.allowedNextStatuses.length > 0 && (
              <form
                onSubmit={handleDetailStatusTransition}
                className="p-4 rounded-2xl border border-[#DCE8E0] dark:border-[#1E3A2F] bg-[#F8FBF9] dark:bg-[#0A2218] space-y-3"
              >
                <div className="text-xs font-bold text-[#142E24] dark:text-[#E2EAE5]">
                  Administrative Status Transition
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <select
                    value={nextStatusInput}
                    onChange={(e) => setNextStatusInput(e.target.value)}
                    className="px-3 py-2 text-xs bg-white dark:bg-[#071912] border border-[#E3EAE5] dark:border-[#163D2F] rounded-xl text-[#142E24] dark:text-[#E2EAE5]"
                  >
                    {selectedOrder.allowedNextStatuses.map((s: string) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={statusReasonInput}
                    onChange={(e) => setStatusReasonInput(e.target.value)}
                    placeholder="Reason recorded in audit log..."
                    className="flex-1 px-3 py-2 text-xs bg-white dark:bg-[#071912] border border-[#E3EAE5] dark:border-[#163D2F] rounded-xl text-[#142E24] dark:text-[#E2EAE5]"
                  />
                  <button
                    type="submit"
                    disabled={updatingStatus || !nextStatusInput}
                    className="px-4 py-2 rounded-xl bg-[#075C3B] hover:bg-[#05482E] text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
                  >
                    {updatingStatus ? 'Saving...' : 'Update Status'}
                  </button>
                </div>
              </form>
            )}

            <div>
              <h4 className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">
                Order Items ({(selectedOrder.items || []).length})
              </h4>
              <div className="divide-y divide-gray-100 dark:divide-[#143427] border border-gray-100 dark:border-[#143427] bg-white dark:bg-[#0E1C17] rounded-xl overflow-hidden">
                {(selectedOrder.items || []).map((item: any) => (
                  <div key={item.id} className="p-3 flex items-center justify-between text-xs gap-3">
                    <div>
                      <p className="font-bold text-gray-800 dark:text-gray-200">
                        {item.listing?.name || item.listingSnapshot?.name || 'Produce'}
                      </p>
                      <p className="text-gray-400 text-[11px]">
                        Qty: {Number(item.quantity)} · Frozen Unit Price: ETB {Number(item.agreedUnitPrice).toLocaleString()}
                        {item.listing?.farmer?.farmerProfile?.farmName
                          ? ` · Farm: ${item.listing.farmer.farmerProfile.farmName}`
                          : ''}
                      </p>
                    </div>
                    <div className="font-bold text-emerald-700 dark:text-emerald-400 shrink-0">
                      ETB {Number(item.subtotal).toLocaleString()}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {Array.isArray(selectedOrder.childOrders) && selectedOrder.childOrders.length > 0 && (
              <div>
                <h4 className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">
                  Vendor Fulfillment Sub-Orders ({selectedOrder.childOrders.length})
                </h4>
                <div className="space-y-2">
                  {selectedOrder.childOrders.map((child: any) => (
                    <div
                      key={child.id}
                      className="p-3 rounded-xl border border-gray-100 dark:border-[#143427] bg-white dark:bg-[#0E1C17] text-xs flex items-center justify-between gap-2"
                    >
                      <div>
                        <p className="font-bold text-gray-800 dark:text-gray-200">
                          #{child.id.slice(0, 8)} ·{' '}
                          {child.items?.[0]?.listing?.farmer?.farmerProfile?.farmName ||
                            child.items?.[0]?.listing?.farmer?.fullName ||
                            'Vendor Order'}
                        </p>
                        <p className="text-[11px] text-gray-500">
                          Status: {child.status} · Worker: {child.deliveryJob?.worker?.fullName || 'Unassigned'}
                        </p>
                      </div>
                      <div className="font-bold text-emerald-700 dark:text-emerald-400">
                        ETB {Number(child.totalAmount).toLocaleString()}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {selectedOrder.deliveryJob && (
              <div className="p-3.5 rounded-xl border border-gray-100 dark:border-[#143427] bg-white dark:bg-[#0E1C17] text-xs space-y-1.5">
                <div className="font-bold text-gray-700 dark:text-gray-200 flex items-center justify-between">
                  <span>Delivery Job · {selectedOrder.deliveryJob.status}</span>
                  <span>
                    {selectedOrder.deliveryJob.worker
                      ? `${selectedOrder.deliveryJob.worker.fullName} (${selectedOrder.deliveryJob.worker.phone})`
                      : 'No courier assigned'}
                  </span>
                </div>
                {Array.isArray(selectedOrder.deliveryJob.events) && selectedOrder.deliveryJob.events.length > 0 && (
                  <div className="text-[11px] text-gray-500 space-y-0.5 pt-1">
                    {selectedOrder.deliveryJob.events.slice(0, 5).map((ev: any) => (
                      <div key={ev.id}>
                        • {ev.status}: {ev.notes || 'Update'} ({new Date(ev.occurredAt).toLocaleString()})
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {Array.isArray(selectedOrder.disputes) && selectedOrder.disputes.length > 0 && (
              <div className="p-3.5 rounded-xl border border-rose-200 dark:border-rose-900/50 bg-rose-50/40 dark:bg-rose-950/20 text-xs space-y-1.5">
                <div className="font-bold text-rose-700 dark:text-rose-300">
                  Order Disputes ({selectedOrder.disputes.length})
                </div>
                {selectedOrder.disputes.map((d: any) => (
                  <div key={d.id} className="text-[11px] text-gray-700 dark:text-gray-300">
                    <span className="font-bold">{d.status}</span> · {d.reason}: {d.description}
                  </div>
                ))}
              </div>
            )}

            <div className="border-t border-gray-100 dark:border-[#143427] pt-3 space-y-1.5 text-xs">
              <div className="flex justify-between text-gray-600 dark:text-gray-400">
                <span>Product Subtotal:</span>
                <span>ETB {Number(selectedOrder.productSubtotal).toLocaleString()}</span>
              </div>
              <div className="flex justify-between text-gray-600 dark:text-gray-400">
                <span>Delivery Logistics Fee:</span>
                <span>ETB {Number(selectedOrder.deliveryFee).toLocaleString()}</span>
              </div>
              <div className="flex justify-between text-gray-600 dark:text-gray-400">
                <span>Platform Commission:</span>
                <span>ETB {Number(selectedOrder.platformCommission).toLocaleString()}</span>
              </div>
              {Number(selectedOrder.payment?.refundAmount || 0) > 0 && (
                <div className="flex justify-between text-amber-600 dark:text-amber-400 font-semibold">
                  <span>Refunded Amount:</span>
                  <span>ETB {Number(selectedOrder.payment.refundAmount).toLocaleString()}</span>
                </div>
              )}
              <div className="flex justify-between text-base font-bold text-[#142E24] dark:text-[#E6F0EB] pt-1 border-t border-gray-100 dark:border-[#143427]">
                <span>Total Amount:</span>
                <span className="text-emerald-600 dark:text-emerald-400">ETB {Number(selectedOrder.totalAmount).toLocaleString()}</span>
              </div>
            </div>

            {Array.isArray(selectedOrder.auditLogs) && selectedOrder.auditLogs.length > 0 && (
              <div className="pt-2 border-t border-gray-100 dark:border-[#143427] space-y-1.5">
                <h4 className="text-xs font-bold text-gray-500 uppercase tracking-wider">
                  Administrative Audit Trail
                </h4>
                {selectedOrder.auditLogs.map((log: any) => (
                  <div
                    key={log.id}
                    className="text-[11px] bg-gray-50 dark:bg-[#0B231A] px-3 py-2 rounded-lg flex items-center justify-between gap-2"
                  >
                    <span className="text-gray-700 dark:text-gray-300">
                      <span className="font-bold">{log.actor?.fullName || 'System'}</span> ({log.action}) — {log.reason || 'Recorded'}
                    </span>
                    <span className="text-gray-400 shrink-0">{new Date(log.occurredAt).toLocaleString()}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </SlideOverDrawer>

      {errorMessage && (
        <div className="fixed top-20 right-6 z-[60] p-3.5 bg-rose-600 text-white text-xs font-semibold rounded-xl shadow-xl flex items-center gap-3">
          <span>{errorMessage}</span>
          <button type="button" onClick={() => setErrorMessage(null)} className="underline cursor-pointer">Dismiss</button>
        </div>
      )}

      <UrlSearchParamSync onSync={setSearch} />

      <ActionDialogModal
        open={Boolean(cancelOrderId)}
        mode="prompt"
        danger
        title="Cancel Order"
        description="Provide an administrative reason recorded in the order audit trail."
        defaultValue="Operational exception / customer request"
        confirmLabel="Confirm Cancellation"
        loading={cancelling}
        onConfirm={confirmCancelOrder}
        onClose={() => setCancelOrderId(null)}
      />

      {/* Refund Slide-Over Drawer */}
      <SlideOverDrawer
        open={Boolean(refundOrderTarget)}
        onClose={() => setRefundOrderTarget(null)}
        maxWidthClass="max-w-md"
        icon={<RotateCcw className="w-5 h-5 text-amber-600" />}
        title={refundOrderTarget ? `Record Refund · #${refundOrderTarget.id.slice(0, 8)}` : 'Record Refund'}
        subtitle={
          refundOrderTarget
            ? `Order total: ETB ${Number(refundOrderTarget.totalAmount).toLocaleString()}`
            : undefined
        }
      >
        {refundOrderTarget && (
          <form onSubmit={confirmRefundOrder} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-gray-600 dark:text-gray-300 mb-1">
                Refund Amount (ETB)
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                max={Number(refundOrderTarget.totalAmount)}
                required
                value={refundAmount}
                onChange={(e) => setRefundAmount(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-[#071912] border border-[#E3EAE5] dark:border-[#163D2F] rounded-xl text-[#142E24] dark:text-[#E2EAE5] focus:outline-none focus:border-[#10B981]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-600 dark:text-gray-300 mb-1">
                Reason (Audit Trail)
              </label>
              <textarea
                rows={4}
                required
                value={refundReason}
                onChange={(e) => setRefundReason(e.target.value)}
                placeholder="Explain the verified refund or dispute resolution..."
                className="w-full px-3 py-2 text-xs bg-white dark:bg-[#071912] border border-[#E3EAE5] dark:border-[#163D2F] rounded-xl text-[#142E24] dark:text-[#E2EAE5] focus:outline-none focus:border-[#10B981]"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRefundOrderTarget(null)}
                disabled={refunding}
                className="px-4 py-2 rounded-xl border border-gray-200 dark:border-[#174A33] text-xs font-semibold text-gray-600 dark:text-gray-300 cursor-pointer"
              >
                Close
              </button>
              <button
                type="submit"
                disabled={refunding}
                className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
              >
                {refunding ? 'Recording...' : 'Record Refund'}
              </button>
            </div>
          </form>
        )}
      </SlideOverDrawer>
    </div>
  );
}
