'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import {
  Search,
  CheckCircle2,
  Eye,
  RefreshCw,
  Tag,
  X,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { adminApi, type PaginationMeta } from '@/lib/adminApi';
import { ActionDialogModal } from '@/components/ui/ActionDialogModal';
import { UrlSearchParamSync } from '@/components/ui/UrlSearchParamSync';

export default function AdminProductsPage() {
  const [products, setProducts] = useState<any[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>({ page: 1, limit: 25, total: 0, totalPages: 1 });
  const [page, setPage] = useState(1);
  const [categories, setCategories] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [stockFilter, setStockFilter] = useState('');
  const [intercityFilter, setIntercityFilter] = useState('');
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [statusDialog, setStatusDialog] = useState<{ productId: string; nextStatus: string } | null>(null);
  const [productDetail, setProductDetail] = useState<any | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const fetchProducts = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminApi.getProductsPaged({
        search: search || undefined,
        status: statusFilter || undefined,
        categoryId: categoryFilter || undefined,
        stock: stockFilter || undefined,
        intercityEligible: intercityFilter || undefined,
        page,
        limit: 25,
      });
      setProducts(res.items || []);
      setMeta(res.meta);
    } catch (err: any) {
      console.error('Failed to load products:', err);
      setErrorMessage(err?.message || 'Unable to load products.');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, categoryFilter, stockFilter, intercityFilter, page]);

  useEffect(() => {
    adminApi
      .getCategories()
      .then((cats) => setCategories(cats || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    fetchProducts();
  }, [fetchProducts]);

  const handleInspectProduct = async (productId: string) => {
    setDetailLoading(true);
    setProductDetail(null);
    setErrorMessage(null);
    try {
      const res = await adminApi.getProductById(productId);
      setProductDetail(res);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Unable to load product details.');
    } finally {
      setDetailLoading(false);
    }
  };

  const handleStatusChange = (productId: string, nextStatus: string) => {
    setErrorMessage(null);
    setStatusDialog({ productId, nextStatus });
  };

  const confirmStatusToggle = async (reason: string) => {
    if (!statusDialog) return;
    const { productId, nextStatus } = statusDialog;
    setUpdatingId(productId);
    setErrorMessage(null);
    try {
      await adminApi.updateProductStatus(productId, nextStatus, reason);
      setProducts((prev) =>
        prev.map((p) => (p.id === productId ? { ...p, status: nextStatus } : p))
      );
      setStatusDialog(null);
      setActionMessage(`Product status successfully updated to ${nextStatus}.`);
      setTimeout(() => setActionMessage(null), 3000);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to update product status.');
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#142E24] dark:text-[#E6F0EB] font-display">
            Product Management
          </h1>
          <p className="text-sm font-medium text-gray-500 dark:text-gray-400 mt-0.5">
            Moderate listings, inventory levels, and categories while safeguarding farmer-set prices.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Link
            href="/dashboard/admin/categories"
            className="flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold bg-[#075C3B] hover:bg-[#05482E] dark:bg-[#10B981] dark:hover:bg-[#059669] text-white dark:text-[#042117] transition-all"
          >
            <Tag className="w-3.5 h-3.5" />
            <span>Manage Categories</span>
          </Link>
          <button
            onClick={fetchProducts}
            className="flex items-center gap-2 px-4 py-2 bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-xl text-xs font-semibold text-[#142E24] dark:text-[#E2EAE5] hover:border-[#10B981] transition-all cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {actionMessage && (
        <div className="p-3.5 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold text-emerald-800 dark:text-emerald-300 rounded-xl flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          <span>{actionMessage}</span>
        </div>
      )}

      {/* Filters Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
        <div className="lg:col-span-2 relative">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            placeholder="Search by product name or farmer..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            className="w-full pl-10 pr-4 py-2 text-xs bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-xl text-[#142E24] dark:text-[#E2EAE5] focus:outline-none focus:border-[#10B981]"
          />
        </div>

        <select
          value={categoryFilter}
          onChange={(e) => {
            setCategoryFilter(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 text-xs bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-xl text-[#142E24] dark:text-[#E2EAE5]"
        >
          <option value="">All Categories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 text-xs bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-xl text-[#142E24] dark:text-[#E2EAE5]"
        >
          <option value="">All Statuses</option>
          <option value="ACTIVE">Active</option>
          <option value="PAUSED">Paused / Hidden</option>
          <option value="OUT_OF_STOCK">Out of Stock</option>
          <option value="REMOVED">Removed</option>
        </select>

        <select
          value={stockFilter}
          onChange={(e) => {
            setStockFilter(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 text-xs bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-xl text-[#142E24] dark:text-[#E2EAE5]"
        >
          <option value="">Any Stock Level</option>
          <option value="low">Low Stock (≤ 10)</option>
        </select>

        <select
          value={intercityFilter}
          onChange={(e) => {
            setIntercityFilter(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 text-xs bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-xl text-[#142E24] dark:text-[#E2EAE5]"
        >
          <option value="">All Channels</option>
          <option value="true">Intercity Eligible</option>
          <option value="false">Local Only</option>
        </select>
      </div>

      {/* Products Table */}
      <div className="bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-gray-50/75 dark:bg-[#0C2A1E]/60 text-gray-500 dark:text-gray-400 font-semibold uppercase tracking-wider border-b border-[#E3EAE5] dark:border-[#163D2F]">
              <tr>
                <th className="px-5 py-3.5">Product & Image</th>
                <th className="px-4 py-3.5">Category</th>
                <th className="px-4 py-3.5">Farmer (Seller)</th>
                <th className="px-4 py-3.5">Farmer Price</th>
                <th className="px-4 py-3.5">Stock Quantity</th>
                <th className="px-4 py-3.5">Status</th>
                <th className="px-5 py-3.5 text-right">Moderation Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-[#143427]">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-5 py-12 text-center text-gray-500">
                    Loading product inventory...
                  </td>
                </tr>
              ) : products.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-12 text-center text-gray-500">
                    No products found matching the criteria.
                  </td>
                </tr>
              ) : (
                products.map((p) => {
                  const isLowStock = p.stockQuantity <= 10;
                  return (
                    <tr key={p.id} className="hover:bg-gray-50/50 dark:hover:bg-[#0E2F22]/30 transition-colors">
                      {/* Product Thumbnail & Name */}
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-xl overflow-hidden relative shrink-0 border border-gray-100 dark:border-gray-800 bg-gray-50">
                            <Image
                              src={p.images[0] || '/images/prod_tomatoes.jpg'}
                              alt={p.name}
                              fill
                              className="object-cover"
                              sizes="40px"
                            />
                          </div>
                          <div>
                            <div className="font-bold text-[#142E24] dark:text-[#E2EAE5]">
                              {p.name}
                            </div>
                            <div className="text-[11px] text-gray-400">
                              Grade: {p.qualityGrade || 'Ungraded'} · {p.intercityEligible ? 'Intercity Eligible' : 'Local Only'}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Category */}
                      <td className="px-4 py-3.5 text-gray-700 dark:text-gray-300 font-medium">
                        {p.category}
                      </td>

                      {/* Farmer */}
                      <td className="px-4 py-3.5">
                        <div className="font-semibold text-gray-800 dark:text-gray-200">{p.farmerName}</div>
                        <div className="text-[11px] text-gray-400">{p.farmerPhone}</div>
                      </td>

                      {/* Farmer Price (Protected) */}
                      <td className="px-4 py-3.5 font-bold text-[#0A7A53] dark:text-[#34D399]">
                        ETB {p.pricePerUnit.toLocaleString()} / {p.unit}
                      </td>

                      {/* Stock Quantity */}
                      <td className="px-4 py-3.5">
                        <span
                          className={`font-semibold ${
                            isLowStock ? 'text-amber-600 dark:text-amber-400 font-bold' : 'text-gray-700 dark:text-gray-300'
                          }`}
                        >
                          {p.stockQuantity} {p.unit}
                        </span>
                        {isLowStock && (
                          <span className="block text-[10px] text-amber-500 font-semibold uppercase tracking-wider">
                            Low Stock Alert
                          </span>
                        )}
                      </td>

                      {/* Status */}
                      <td className="px-4 py-3.5">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                            p.status === 'ACTIVE'
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : p.status === 'PAUSED'
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                              : 'bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300'
                          }`}
                        >
                          {p.status}
                        </span>
                      </td>

                      {/* Actions */}
                      <td className="px-5 py-3.5 text-right space-x-1.5 whitespace-nowrap">
                        <button
                          onClick={() => handleInspectProduct(p.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold border border-gray-200 dark:border-[#174A33] text-gray-700 dark:text-gray-200 hover:border-emerald-500 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" /> Inspect
                        </button>
                        <button
                          disabled={updatingId === p.id}
                          onClick={() => handleStatusChange(p.id, p.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE')}
                          className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                            p.status === 'ACTIVE'
                              ? 'border-amber-200 text-amber-700 hover:bg-amber-50 dark:border-amber-900/60 dark:text-amber-300'
                              : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-900/60 dark:text-emerald-300'
                          }`}
                        >
                          {p.status === 'ACTIVE' ? 'Hide / Pause' : 'Restore'}
                        </button>
                        {p.status !== 'REMOVED' && (
                          <button
                            disabled={updatingId === p.id}
                            onClick={() => handleStatusChange(p.id, 'REMOVED')}
                            className="px-2.5 py-1.5 rounded-xl text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/20 cursor-pointer"
                          >
                            Remove
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="px-5 py-3 border-t border-[#E3EAE5] dark:border-[#163D2F] flex items-center justify-between text-xs text-gray-500 dark:text-gray-400">
          <span>
            Page {meta.page} of {meta.totalPages} ({meta.total} products)
          </span>
          <div className="flex items-center gap-2">
            <button
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-3 py-1 rounded-lg border border-gray-200 dark:border-[#163D2F] disabled:opacity-40 flex items-center gap-1 cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" /> Prev
            </button>
            <button
              disabled={page >= meta.totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="px-3 py-1 rounded-lg border border-gray-200 dark:border-[#163D2F] disabled:opacity-40 flex items-center gap-1 cursor-pointer"
            >
              Next <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Product Moderation Dossier Modal */}
      {(productDetail || detailLoading) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-2xl max-h-[88vh] overflow-y-auto bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl shadow-2xl p-6 space-y-4 text-xs">
            <div className="flex items-start justify-between border-b border-gray-100 dark:border-[#163D2F] pb-3">
              <div>
                <h2 className="text-lg font-bold text-[#142E24] dark:text-[#E6F0EB]">
                  {productDetail?.product?.name || 'Loading listing...'}
                </h2>
                {productDetail?.product && (
                  <p className="text-gray-500 dark:text-gray-400">
                    {productDetail.product.category?.name} · Farmer: {productDetail.product.farmer?.fullName}
                  </p>
                )}
              </div>
              <button onClick={() => setProductDetail(null)} className="text-gray-400 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            {detailLoading ? (
              <p className="text-center py-8 text-gray-500">Loading listing details...</p>
            ) : (
              productDetail?.product && (
                <div className="space-y-4">
                  <p className="text-gray-700 dark:text-gray-300">
                    {productDetail.product.description || 'No description provided.'}
                  </p>
                  <div className="grid grid-cols-3 gap-3">
                    <div className="p-3 rounded-xl bg-gray-50 dark:bg-[#0E261D]">
                      <p className="text-gray-400">Price</p>
                      <p className="font-bold">
                        ETB {Number(productDetail.product.pricePerUnit).toLocaleString()} / {productDetail.product.unit}
                      </p>
                    </div>
                    <div className="p-3 rounded-xl bg-gray-50 dark:bg-[#0E261D]">
                      <p className="text-gray-400">Orders Count</p>
                      <p className="font-bold">{productDetail.product._count?.orderItems ?? 0}</p>
                    </div>
                    <div className="p-3 rounded-xl bg-gray-50 dark:bg-[#0E261D]">
                      <p className="text-gray-400">Moderation Reports</p>
                      <p className="font-bold">{(productDetail.product.reports || []).length}</p>
                    </div>
                  </div>
                  {(productDetail.auditHistory || []).length > 0 && (
                    <div>
                      <h3 className="font-bold text-sm mb-2">Moderation History</h3>
                      <div className="space-y-1.5 max-h-40 overflow-y-auto">
                        {productDetail.auditHistory.map((log: any) => (
                          <div key={log.id} className="p-2.5 rounded-xl bg-gray-50 dark:bg-[#0E261D] flex justify-between">
                            <span>
                              <strong>{log.actor?.fullName || 'System'}</strong>: {log.reason || log.action}
                            </span>
                            <span className="text-gray-400">{new Date(log.occurredAt).toLocaleDateString()}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )
            )}
          </div>
        </div>
      )}

      {errorMessage && (
        <div className="fixed top-20 right-6 z-50 p-3.5 bg-rose-600 text-white text-xs font-semibold rounded-xl shadow-xl flex items-center gap-3">
          <span>{errorMessage}</span>
          <button type="button" onClick={() => setErrorMessage(null)} className="underline cursor-pointer">Dismiss</button>
        </div>
      )}

      <UrlSearchParamSync onSync={setSearch} />

      <ActionDialogModal
        open={Boolean(statusDialog)}
        mode="prompt"
        danger={statusDialog?.nextStatus === 'PAUSED'}
        title={`Change Product Status to ${statusDialog?.nextStatus || ''}`}
        description="Provide an administrative moderation note recorded in the audit log."
        defaultValue="Routine administrative moderation"
        confirmLabel="Update Listing Status"
        loading={Boolean(updatingId)}
        onConfirm={confirmStatusToggle}
        onClose={() => setStatusDialog(null)}
      />
    </div>
  );
}
