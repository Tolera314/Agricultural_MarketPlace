'use client';

import React, { useState, useEffect } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import {
  ShoppingCart,
  Search,
  Filter,
  CheckCircle2,
  Clock,
  Truck,
  Eye,
  Menu,
  Check,
  X,
  Phone,
  MapPin,
  Package,
  RefreshCw,
} from 'lucide-react';
import { farmerApi } from '@/lib/farmerApi';
import { PaginationBar } from '@/components/ui/PaginationBar';
import { logisticsApi } from '@/lib/logisticsApi';
import { useDashboardSidebar } from '@/context/SidebarContext';
import { FarmerHeaderControls } from '@/components/farmer/FarmerHeaderControls';

interface FarmerOrder {
  id: string;
  orderNumber: string;
  product: string;
  buyer: string;
  buyerPhone: string;
  deliveryLocation: string;
  quantity: string;
  totalPrice: string;
  status: string;
  tradeType?: string;
  requiresDelivery?: boolean;
  originCity?: string | null;
  destinationCity?: string | null;
  shipmentTrackingNumber?: string | null;
  shipmentStatus?: string | null;
  date: string;
  image: string | null;
}

export default function FarmerOrdersPage(props: any) {
  const { openSidebar } = useDashboardSidebar();
  const onOpenSidebar = props?.onOpenSidebar || openSidebar;
  const [orders, setOrders] = useState<FarmerOrder[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(true);
  const [ordersError, setOrdersError] = useState<string | null>(null);
  const [ordersActionError, setOrdersActionError] = useState<string | null>(null);
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [selectedOrder, setSelectedOrder] = useState<FarmerOrder | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);

  useEffect(() => {
    setPage(1);
  }, [search, statusFilter]);

  const loadOrders = async () => {
    setLoadingOrders(true);
    setOrdersError(null);
    try {
      const res = await farmerApi.getOrders();
      if (res && res.data && Array.isArray(res.data)) {
        const mapped = res.data.map((o: any) => ({
          id: o.id,
          orderNumber: o.orderNumber,
          product: o.productName,
          buyer: o.buyerName,
          buyerPhone: o.buyerPhone || 'Not provided',
          deliveryLocation: o.deliveryAddress,
          quantity: `${o.quantity} ${o.unit}`,
          totalPrice: `ETB ${Number(o.totalPrice).toLocaleString()}`,
          status: o.status,
          tradeType: o.tradeType || 'LOCAL',
          requiresDelivery: o.requiresDelivery !== false,
          originCity: o.originCity,
          destinationCity: o.destinationCity,
          shipmentTrackingNumber: o.shipmentTrackingNumber,
          shipmentStatus: o.shipmentStatus,
          date: new Date(o.createdAt).toLocaleDateString(),
          image: o.productImage || o.imageUrl || null,
        }));
        setOrders(mapped);
      } else {
        setOrders([]);
      }
    } catch (err: any) {
      setOrders([]);
      setOrdersError(err?.message || 'Unable to load customer orders from database.');
    } finally {
      setLoadingOrders(false);
    }
  };

  useEffect(() => {
    loadOrders();
  }, []);

  const filteredOrders = orders.filter((o) => {
    const matchesStatus =
      statusFilter === 'ALL'
        ? true
        : statusFilter === 'INTERCITY'
        ? o.tradeType === 'INTERCITY'
        : o.status === statusFilter;
    const matchesSearch =
      o.product.toLowerCase().includes(search.toLowerCase()) ||
      o.buyer.toLowerCase().includes(search.toLowerCase()) ||
      o.orderNumber.toLowerCase().includes(search.toLowerCase());
    return matchesStatus && matchesSearch;
  });

  const confirmAvailability = async (id: string) => {
    const previousOrders = orders;
    const previousSelected = selectedOrder;
    setUpdatingOrderId(id);
    setOrdersActionError(null);
    setOrders((prev) => prev.map((o) => (o.id === id ? { ...o, status: 'READY_FOR_PICKUP' } : o)));
    if (selectedOrder?.id === id) {
      setSelectedOrder((prev) => (prev ? { ...prev, status: 'READY_FOR_PICKUP' } : null));
    }
    try {
      await logisticsApi.confirmFarmerAvailability(id);
    } catch (err: any) {
      setOrders(previousOrders);
      setSelectedOrder(previousSelected);
      setOrdersActionError(err?.message || 'Unable to confirm produce availability. Reverted status.');
      await loadOrders();
    } finally {
      setUpdatingOrderId(null);
    }
  };

  const updateOrderStatus = async (id: string, newStatus: string) => {
    const previousOrders = orders;
    const previousSelected = selectedOrder;
    setUpdatingOrderId(id);
    setOrdersActionError(null);
    setOrders((prev) =>
      prev.map((o) => (o.id === id ? { ...o, status: newStatus } : o))
    );
    if (selectedOrder?.id === id) {
      setSelectedOrder((prev) => (prev ? { ...prev, status: newStatus } : null));
    }
    try {
      await farmerApi.updateOrderStatus(id, newStatus);
    } catch (err: any) {
      setOrders(previousOrders);
      setSelectedOrder(previousSelected);
      setOrdersActionError(err?.message || 'Unable to update order status. Please try again.');
      await loadOrders();
    } finally {
      setUpdatingOrderId(null);
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'PENDING':
      case 'PENDING_APPROVAL':
      case 'PENDING_PAYMENT':
        return <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300">{status.replace(/_/g, ' ')}</span>;
      case 'CONFIRMED':
      case 'PREPARING':
        return <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300">{status === 'CONFIRMED' ? 'Confirmed' : 'Harvesting / Packing'}</span>;
      case 'READY_FOR_PICKUP':
        return <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-300">Ready for Pickup</span>;
      case 'IN_TRANSIT':
        return <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-cyan-100 text-cyan-800 dark:bg-cyan-900/30 dark:text-cyan-300">In Transit</span>;
      case 'DELIVERED':
        return <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300">Completed &amp; Paid</span>;
      case 'PARTIALLY_DELIVERED':
      case 'DISPUTED':
        return <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-rose-100 text-rose-800 dark:bg-rose-900/30 dark:text-rose-300">{status.replace(/_/g, ' ')}</span>;
      default:
        return <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-gray-100 text-gray-700 dark:bg-white/10 dark:text-gray-300">{status.replace(/_/g, ' ')}</span>;
    }
  };

  return (
    <div className="flex-1 flex flex-col overflow-hidden bg-[#F4F6F5] dark:bg-[#0B1512]">
      {/* Header */}
      <header className="shrink-0 bg-white dark:bg-[#0D2118] border-b border-gray-100 dark:border-white/5 px-4 sm:px-6 h-16 flex items-center justify-between shadow-sm">
        <div className="flex items-center gap-3">
          <button
            onClick={onOpenSidebar}
            className="lg:hidden p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-white/5 text-gray-500 dark:text-gray-400 transition-colors cursor-pointer"
          >
            <Menu className="w-5 h-5" />
          </button>
          <div>
            <h1 className="text-lg font-extrabold text-[#173F35] dark:text-white flex items-center gap-2">
              <ShoppingCart className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
              Farmer Orders
            </h1>
            <p className="text-xs text-gray-500 dark:text-gray-400 hidden sm:block">
              Manage incoming produce requests and pack orders for couriers
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <Link
            href="/dashboard/farmer/deliveries"
            className="hidden sm:flex px-3.5 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/40 text-xs font-bold items-center gap-1.5 hover:bg-emerald-100 transition-colors"
          >
            <Truck className="w-3.5 h-3.5" />
            <span>Track Deliveries</span>
          </Link>
          <FarmerHeaderControls />
        </div>
      </header>

      {/* Main Content Area */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
        {ordersActionError && (
          <div role="alert" className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs flex items-center justify-between gap-2">
            <span className="font-semibold">{ordersActionError}</span>
            <button onClick={() => setOrdersActionError(null)} className="underline font-bold cursor-pointer shrink-0">
              Dismiss
            </button>
          </div>
        )}
        {ordersError && (
          <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs flex items-center justify-between gap-2">
            <span className="font-semibold">{ordersError}</span>
            <button onClick={loadOrders} className="underline font-bold cursor-pointer shrink-0">
              Retry
            </button>
          </div>
        )}
        {/* Filter bar */}
        <div className="bg-white dark:bg-[#0D2118] rounded-2xl border border-gray-100 dark:border-white/5 p-4 flex flex-col sm:flex-row gap-3 items-center justify-between shadow-xs">
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              placeholder="Search product, buyer, order #..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-xs bg-gray-50 dark:bg-white/5 border border-gray-200 dark:border-white/10 rounded-xl focus:outline-none focus:border-emerald-500"
            />
          </div>

          {/* Status Pills */}
          <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto">
            {['ALL', 'INTERCITY', 'CONFIRMED', 'PREPARING', 'READY_FOR_PICKUP', 'IN_TRANSIT', 'DELIVERED', 'PARTIALLY_DELIVERED', 'DISPUTED', 'CANCELLED'].map((st) => (
              <button
                key={st}
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                  statusFilter === st
                    ? 'bg-[#173F35] text-white shadow-xs'
                    : 'bg-gray-100 dark:bg-white/5 text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-white/10'
                }`}
              >
                {st === 'ALL' ? 'All Orders' : st === 'INTERCITY' ? 'Inter-City Bulk' : st.replace(/_/g, ' ')}
              </button>
            ))}
          </div>
        </div>

        {/* Orders Table */}
        <div className="bg-white dark:bg-[#0D2118] rounded-2xl border border-gray-100 dark:border-white/5 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-gray-50 dark:bg-white/5 text-gray-500 dark:text-gray-400 border-b border-gray-100 dark:border-white/5 uppercase font-bold text-[10px]">
                <tr>
                  <th className="px-5 py-3.5">Order</th>
                  <th className="px-4 py-3.5">Buyer</th>
                  <th className="px-4 py-3.5">Quantity</th>
                  <th className="px-4 py-3.5">Total (ETB)</th>
                  <th className="px-4 py-3.5">Status</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-white/5 font-medium">
                {filteredOrders.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-gray-400">
                      No orders found matching your filter criteria.
                    </td>
                  </tr>
                ) : (
                  filteredOrders.slice((page - 1) * pageSize, page * pageSize).map((ord) => (
                    <tr
                      key={ord.id}
                      className="hover:bg-gray-50/70 dark:hover:bg-white/[0.02] transition-colors"
                    >
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-xl overflow-hidden bg-gray-100 dark:bg-white/5 relative shrink-0 flex items-center justify-center">
                            {ord.image ? (
                              <Image
                                src={ord.image}
                                alt={ord.product}
                                fill
                                className="object-cover"
                              />
                            ) : (
                              <Package className="w-4 h-4 text-emerald-700/50 dark:text-emerald-400/60" />
                            )}
                          </div>
                          <div>
                            <div className="font-bold text-gray-800 dark:text-white flex items-center gap-1.5 flex-wrap">
                              <span>{ord.product}</span>
                              {ord.requiresDelivery === false && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 text-[9px] font-black">
                                  SELF-PICKUP
                                </span>
                              )}
                              {ord.tradeType === 'INTERCITY' && (
                                <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300 text-[9px] font-black">
                                  INTER-CITY
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-gray-400">
                              {ord.orderNumber} · {ord.date}
                              {ord.shipmentTrackingNumber ? ` · #${ord.shipmentTrackingNumber}` : ''}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="font-semibold text-gray-800 dark:text-gray-200">
                          {ord.buyer}
                        </div>
                        <div className="text-[11px] text-gray-400 flex items-center gap-1">
                          <MapPin className="w-3 h-3" />
                          {ord.deliveryLocation}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-gray-700 dark:text-gray-300 font-bold">
                        {ord.quantity}
                      </td>
                      <td className="px-4 py-3.5 text-emerald-600 dark:text-emerald-400 font-extrabold">
                        {ord.totalPrice}
                      </td>
                      <td className="px-4 py-3.5">
                        {getStatusBadge(ord.status)}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {ord.status === 'CONFIRMED' && ord.tradeType === 'INTERCITY' && (
                            <button
                              disabled={updatingOrderId === ord.id}
                              onClick={() => confirmAvailability(ord.id)}
                              className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white font-bold hover:bg-indigo-700 disabled:opacity-50 transition-colors cursor-pointer"
                            >
                              Confirm Availability
                            </button>
                          )}
                          {(ord.status === 'PENDING' || (ord.status === 'CONFIRMED' && ord.tradeType !== 'INTERCITY')) && (
                            <button
                              disabled={updatingOrderId === ord.id}
                              onClick={() => updateOrderStatus(ord.id, 'PREPARING')}
                              className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-bold hover:bg-emerald-700 disabled:opacity-50 transition-colors cursor-pointer"
                            >
                              Accept
                            </button>
                          )}
                          {ord.status === 'PREPARING' && (
                            <button
                              disabled={updatingOrderId === ord.id}
                              onClick={() => updateOrderStatus(ord.id, 'READY_FOR_PICKUP')}
                              className="px-2.5 py-1 rounded-lg bg-purple-600 text-white font-bold hover:bg-purple-700 disabled:opacity-50 transition-colors cursor-pointer"
                            >
                              Mark Ready
                            </button>
                          )}
                          {ord.status === 'READY_FOR_PICKUP' && ord.requiresDelivery === false && (
                            <button
                              disabled={updatingOrderId === ord.id}
                              onClick={() => updateOrderStatus(ord.id, 'DELIVERED')}
                              className="px-2.5 py-1 rounded-lg bg-emerald-700 text-white font-bold hover:bg-emerald-800 disabled:opacity-50 transition-colors cursor-pointer"
                            >
                              Complete Pickup
                            </button>
                          )}
                          <button
                            onClick={() => setSelectedOrder(ord)}
                            className="p-1.5 rounded-lg border border-gray-200 dark:border-white/10 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-white/5"
                            title="View details"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <PaginationBar
            page={page}
            totalPages={Math.max(1, Math.ceil(filteredOrders.length / pageSize))}
            totalItems={filteredOrders.length}
            pageSize={pageSize}
            loading={loadingOrders}
            itemLabel="orders"
            onPageChange={setPage}
            onPageSizeChange={(nextSize) => {
              setPage(1);
              setPageSize(nextSize);
            }}
          />
        </div>
      </div>

      {/* Order Details Slide-Over Drawer */}
      {selectedOrder && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs"
          onClick={() => setSelectedOrder(null)}
        >
          <div
            className="w-full max-w-lg h-full bg-white dark:bg-[#0D2118] p-6 shadow-2xl border-l border-gray-100 dark:border-white/10 overflow-y-auto animate-in slide-in-from-right duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-4 border-b border-gray-100 dark:border-white/10">
              <div>
                <h3 className="font-extrabold text-base text-gray-800 dark:text-white">
                  Order Details {selectedOrder.orderNumber}
                </h3>
                <span className="text-xs text-gray-400">{selectedOrder.date}</span>
              </div>
              <button
                onClick={() => setSelectedOrder(null)}
                className="p-1.5 rounded-full hover:bg-gray-100 dark:hover:bg-white/10 text-gray-400"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="py-4 space-y-3 text-xs">
              <div className="flex items-center gap-3 p-3 bg-gray-50 dark:bg-white/5 rounded-2xl">
                <div className="w-12 h-12 rounded-xl overflow-hidden bg-emerald-50 dark:bg-emerald-950/30 relative shrink-0 flex items-center justify-center">
                  {selectedOrder.image ? (
                    <Image src={selectedOrder.image} alt={selectedOrder.product} fill className="object-cover" />
                  ) : (
                    <Package className="w-5 h-5 text-emerald-700/50 dark:text-emerald-400/60" />
                  )}
                </div>
                <div>
                  <h4 className="font-bold text-sm text-gray-800 dark:text-white">{selectedOrder.product}</h4>
                  <p className="text-gray-500">Qty: {selectedOrder.quantity} · Total: <span className="font-bold text-emerald-600">{selectedOrder.totalPrice}</span></p>
                </div>
              </div>

              <div className="p-3 bg-gray-50 dark:bg-white/5 rounded-2xl space-y-1">
                <div className="font-bold text-gray-700 dark:text-gray-300">Buyer Information</div>
                <div className="text-gray-600 dark:text-gray-400">{selectedOrder.buyer}</div>
                <div className="text-gray-600 dark:text-gray-400 flex items-center gap-1.5"><Phone className="w-3.5 h-3.5" /> {selectedOrder.buyerPhone}</div>
                <div className="text-gray-600 dark:text-gray-400 flex items-center gap-1.5"><MapPin className="w-3.5 h-3.5" /> {selectedOrder.deliveryLocation}</div>
              </div>

              <div className="flex items-center justify-between p-3 border border-emerald-200 dark:border-emerald-800/40 rounded-2xl bg-emerald-50/50 dark:bg-emerald-950/20">
                <span className="font-bold text-emerald-800 dark:text-emerald-300">Status</span>
                {getStatusBadge(selectedOrder.status)}
              </div>
            </div>

            <div className="pt-2 flex justify-end gap-2">
              <button
                onClick={() => setSelectedOrder(null)}
                className="px-4 py-2 rounded-xl bg-gray-100 dark:bg-white/10 font-bold text-xs"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
