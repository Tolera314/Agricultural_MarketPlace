'use client';

import React, { useState, useRef, useEffect } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import {
  Plus, Search, Filter, Pencil, Trash2, Eye, X, Check,
  ChevronDown, Upload, Package, AlertTriangle,
  ToggleLeft, ToggleRight, CheckSquare, Square, Menu,
  ArrowUpDown, LayoutGrid, List, Sparkles, Lock, ShieldAlert,
} from 'lucide-react';
import { onboardingApi } from '@/lib/onboardingApi';
import { farmerApi } from '@/lib/farmerApi';
import { buyerApi } from '@/lib/buyerApi';
import { useAuth } from '@/context/AuthContext';
import { PaginationBar } from '@/components/ui/PaginationBar';
import { FarmerHeaderControls } from '@/components/farmer/FarmerHeaderControls';

// ─────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────
type Status   = 'Active' | 'Draft' | 'Out of Stock';
type Category = string;
type Unit     = 'kg' | 'quintal' | 'piece' | 'liter';

interface Product {
  id: string;
  name: string;
  category: Category;
  categoryId?: string;
  price: number;
  unit: Unit;
  stock: number;
  grade: string;
  status: Status;
  image: string;
  imagePublicId?: string;
  description: string;
}

// ─────────────────────────────────────────────
// Catalog constants
// ─────────────────────────────────────────────
const UNITS: Unit[]           = ['kg', 'quintal', 'piece', 'liter'];
const GRADES                  = ['Grade A', 'Grade B', 'Grade C'];

const STATUS_STYLES: Record<Status, string> = {
  'Active':       'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300',
  'Draft':        'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300',
  'Out of Stock': 'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300',
};

const EMPTY_FORM = {
  name: '', category: '' as Category, description: '',
  price: '', unit: 'kg' as Unit, stock: '', grade: 'Grade A',
  status: 'Active' as Status, image: '',
  intercityEligible: true,
  minBulkOrderQty: '100',
  cargoVolumePerUnitM3: '0.003',
  handlingRequirement: 'VENTILATED_CRATE',
};

// ─────────────────────────────────────────────
// Delete Confirm Modal
// ─────────────────────────────────────────────
function DeleteModal({ names, onConfirm, onCancel }: {
  names: string[]; onConfirm: () => void; onCancel: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onCancel} />
      <div className="relative bg-white dark:bg-[#0D2118] rounded-2xl shadow-2xl p-6 w-full max-w-sm border border-gray-100 dark:border-white/10">
        <div className="flex flex-col items-center text-center gap-3">
          <div className="w-12 h-12 rounded-full bg-rose-100 dark:bg-rose-900/30 flex items-center justify-center">
            <AlertTriangle className="w-6 h-6 text-rose-600" />
          </div>
          <h3 className="text-base font-bold text-gray-800 dark:text-white">
            {names.length === 1 ? 'Delete Product?' : `Delete ${names.length} Products?`}
          </h3>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            {names.length === 1
              ? <><span className="font-semibold text-gray-700 dark:text-gray-200">{names[0]}</span> will be permanently removed.</>
              : 'Selected products will be permanently removed.'}
          </p>
          <div className="flex gap-3 w-full mt-1">
            <button onClick={onCancel} className="flex-1 py-2.5 rounded-xl border border-gray-200 dark:border-white/10 text-sm font-semibold text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-white/5 transition-colors cursor-pointer">
              Cancel
            </button>
            <button onClick={onConfirm} className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-bold transition-colors cursor-pointer">
              Delete
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────
// Add / Edit Slide-over Modal
// ─────────────────────────────────────────────
function ProductModal({ initial, isVerified = true, categoryOptions = [], onSave, onClose }: {
  initial?: Product;
  isVerified?: boolean;
  categoryOptions?: Array<{ id: string; name: string }>;
  onSave: (data: Omit<Product, 'id'> & { id?: string }, draft: boolean) => Promise<void> | void;
  onClose: () => void;
}) {
  const [form, setForm] = useState(
    initial
      ? { name: initial.name, category: initial.category, description: initial.description,
          price: String(initial.price), unit: initial.unit, stock: String(initial.stock),
          grade: initial.grade, status: initial.status, image: initial.image,
          imagePublicId: initial.imagePublicId || '',
          intercityEligible: Boolean((initial as any).intercityEligible ?? true),
          minBulkOrderQty: String((initial as any).minBulkOrderQty || '100'),
          cargoVolumePerUnitM3: String((initial as any).cargoVolumePerUnitM3 || '0.003'),
          handlingRequirement: (initial as any).handlingRequirement || 'VENTILATED_CRATE' }
      : { ...EMPTY_FORM, category: categoryOptions[0]?.name || '', imagePublicId: '' }
  );
  const [dragOver, setDragOver] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [removedImage, setRemovedImage] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!initial && !form.category && categoryOptions.length > 0) {
      setForm((p) => ({ ...p, category: categoryOptions[0].name }));
    }
  }, [initial, form.category, categoryOptions]);

  const modalCategoryChoices = Array.from(
    new Set([
      ...categoryOptions.map((c) => c.name),
      ...(initial?.category ? [initial.category] : []),
    ].filter(Boolean))
  );

  const set = (k: string, v: string) => setForm(p => ({ ...p, [k]: v }));

  const handleFile = async (file: File) => {
    setUploadingImage(true);
    setModalError(null);
    try {
      const uploaded = await farmerApi.uploadImage(file);
      setRemovedImage(false);
      setForm(p => ({
        ...p,
        image: uploaded.secureUrl,
        imagePublicId: uploaded.publicId || '',
      }));
    } catch (err: any) {
      setModalError(err?.message || 'Failed to upload product image. Please try JPEG/PNG/WebP under 5MB.');
    } finally {
      setUploadingImage(false);
    }
  };

  const handleSubmit = async (draft: boolean) => {
    setModalError(null);
    if (!form.name.trim() || !form.price) {
      setModalError('Product name and unit price are required.');
      return;
    }
    if (!draft && !isVerified) {
      setModalError('Product publishing is locked until your farm account is verified by an administrator.');
      return;
    }
    const matchedCategory = categoryOptions.find(
      (c) => c.name.toLowerCase() === String(form.category).toLowerCase() || c.id === form.category
    );
    await onSave({
      ...(initial ? { id: initial.id } : {}),
      name: form.name.trim(),
      category: form.category as Category,
      ...(matchedCategory ? { categoryId: matchedCategory.id } : {}),
      description: form.description,
      price: Number(form.price),
      unit: form.unit as Unit,
      stock: Number(form.stock || 0),
      grade: form.grade,
      status: draft ? 'Draft' : 'Active',
      image: form.image || '',
      ...(form.imagePublicId ? { imagePublicId: form.imagePublicId } : {}),
      ...(initial && removedImage && !form.image ? { removeImage: true } : {}),
      intercityEligible: Boolean(form.intercityEligible),
      minBulkOrderQty: form.minBulkOrderQty ? Number(form.minBulkOrderQty) : undefined,
      cargoVolumePerUnitM3: form.cargoVolumePerUnitM3 ? Number(form.cargoVolumePerUnitM3) : undefined,
      handlingRequirement: form.handlingRequirement,
    } as any, draft);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-end">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-white dark:bg-[#0D2118] h-full w-full max-w-lg shadow-2xl flex flex-col border-l border-gray-100 dark:border-white/10 animate-in slide-in-from-right duration-200">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 dark:border-white/5 shrink-0">
          <div>
            <h2 className="text-base font-bold text-gray-800 dark:text-white">
              {initial ? 'Edit Product' : 'Add New Product'}
            </h2>
            <p className="text-xs text-gray-400 mt-0.5">
              {initial ? 'Update listing details' : 'Fill in details to list your product'}
            </p>
          </div>
          <button onClick={onClose} className="p-2 rounded-xl hover:bg-gray-100 dark:hover:bg-white/5 text-gray-400 cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
          {modalError && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-700 dark:text-rose-300">
              {modalError}
            </div>
          )}
          {/* Image upload */}
          <div>
            <label className="block text-xs font-bold text-gray-600 dark:text-gray-300 mb-1.5">Product Image</label>
            <div
              onDragOver={e => { e.preventDefault(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)}
              onDrop={e => { e.preventDefault(); setDragOver(false); if (e.dataTransfer.files[0]) void handleFile(e.dataTransfer.files[0]); }}
              onClick={() => !uploadingImage && fileRef.current?.click()}
              className={`relative rounded-xl border-2 border-dashed cursor-pointer flex items-center justify-center overflow-hidden transition-colors ${
                dragOver ? 'border-emerald-400 bg-emerald-50 dark:bg-emerald-900/20' : 'border-gray-200 dark:border-white/10 hover:border-emerald-300'
              }`}
              style={{ height: 110 }}
            >
              {uploadingImage ? (
                <div className="flex flex-col items-center gap-1.5 text-emerald-600">
                  <Sparkles className="w-5 h-5 animate-spin" />
                  <span className="text-xs font-semibold">Uploading to secure cloud storage...</span>
                </div>
              ) : form.image ? (
                <>
                  <Image src={form.image} alt="preview" fill className="object-cover" />
                  <div className="absolute inset-0 bg-black/30 flex items-center justify-center opacity-0 hover:opacity-100 transition-opacity">
                    <Upload className="w-6 h-6 text-white" />
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setRemovedImage(true);
                      setForm(p => ({ ...p, image: '', imagePublicId: '' }));
                    }}
                    title="Remove product image"
                    aria-label="Remove product image"
                    className="absolute top-2 right-2 z-10 inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-600/90 hover:bg-rose-700 text-white text-[10px] font-bold shadow cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Remove</span>
                  </button>
                </>
              ) : (
                <div className="flex flex-col items-center gap-1.5 text-gray-400">
                  <Upload className="w-6 h-6" />
                  <span className="text-xs font-medium">Drag & drop or click to upload</span>
                </div>
              )}
              <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={e => e.target.files?.[0] && void handleFile(e.target.files[0])} />
            </div>
          </div>

          {/* Name */}
          <div>
            <label className="block text-xs font-bold text-gray-600 dark:text-gray-300 mb-1.5">Product Name <span className="text-rose-500">*</span></label>
            <input value={form.name} onChange={e => set('name', e.target.value)} placeholder="e.g. Organic Tomatoes"
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-gray-200 dark:border-white/10 bg-white dark:bg-white/5 text-gray-800 dark:text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-400 transition-all" />
          </div>

          {/* Category + Grade */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-gray-600 dark:text-gray-300 mb-1.5">Category</label>
              <div className="relative">
                <select value={form.category} onChange={e => set('category', e.target.value)}
                  className="w-full appearance-none px-3.5 py-2.5 text-sm rounded-xl border border-gray-200 dark:border-white/10 bg-white dark:bg-[#0D2118] text-gray-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-400 cursor-pointer">
                  {modalCategoryChoices.length === 0 ? (
                    <option value="">Loading active categories...</option>
                  ) : (
                    modalCategoryChoices.map(c => (
                      <option key={c} value={c}>{c}</option>
                    ))
                  )}
                </select>
                <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400 pointer-events-none" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-600 dark:text-gray-300 mb-1.5">Grade</label>
              <div className="relative">
                <select value={form.grade} onChange={e => set('grade', e.target.value)}
                  className="w-full appearance-none px-3.5 py-2.5 text-sm rounded-xl border border-gray-200 dark:border-white/10 bg-white dark:bg-[#0D2118] text-gray-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-400 cursor-pointer">
                  {GRADES.map(g => <option key={g}>{g}</option>)}
                </select>
                <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400 pointer-events-none" />
              </div>
            </div>
          </div>

          {/* Description */}
          <div>
            <label className="block text-xs font-bold text-gray-600 dark:text-gray-300 mb-1.5">Description</label>
            <textarea value={form.description} onChange={e => set('description', e.target.value)} rows={3}
              placeholder="Describe quality, origin, etc."
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-gray-200 dark:border-white/10 bg-white dark:bg-white/5 text-gray-800 dark:text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-400 transition-all resize-none" />
          </div>

          {/* Price + Unit */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-gray-600 dark:text-gray-300 mb-1.5">Price <span className="text-rose-500">*</span></label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-gray-400">ETB</span>
                <input type="number" min="0" value={form.price} onChange={e => set('price', e.target.value)} placeholder="0"
                  className="w-full pl-10 pr-3.5 py-2.5 text-sm rounded-xl border border-gray-200 dark:border-white/10 bg-white dark:bg-white/5 text-gray-800 dark:text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-400 transition-all" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-600 dark:text-gray-300 mb-1.5">Unit</label>
              <div className="relative">
                <select value={form.unit} onChange={e => set('unit', e.target.value)}
                  className="w-full appearance-none px-3.5 py-2.5 text-sm rounded-xl border border-gray-200 dark:border-white/10 bg-white dark:bg-[#0D2118] text-gray-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-400 cursor-pointer">
                  {UNITS.map(u => <option key={u}>{u}</option>)}
                </select>
                <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400 pointer-events-none" />
              </div>
            </div>
          </div>

          {/* Stock */}
          <div>
            <label className="block text-xs font-bold text-gray-600 dark:text-gray-300 mb-1.5">Available Stock</label>
            <input type="number" min="0" value={form.stock} onChange={e => set('stock', e.target.value)} placeholder="0"
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-gray-200 dark:border-white/10 bg-white dark:bg-white/5 text-gray-800 dark:text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-400 transition-all" />
          </div>

          {/* Inter-City Trade & Bulk Logistics Capabilities */}
          <div className="p-4 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-800/60 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <span className="block text-xs font-bold text-[#142E24] dark:text-[#E6F0EB]">Inter-City Bulk Trade</span>
                <span className="block text-[11px] text-gray-500 dark:text-gray-400">Permit commercial multi-quintal purchases from other cities</span>
              </div>
              <button
                type="button"
                onClick={() => set('intercityEligible', form.intercityEligible ? '' : 'true')}
                className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${form.intercityEligible ? 'bg-emerald-600' : 'bg-gray-300 dark:bg-gray-700'}`}
              >
                <span className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out ${form.intercityEligible ? 'translate-x-4' : 'translate-x-0'}`} />
              </button>
            </div>

            {form.intercityEligible && (
              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-emerald-200/50 dark:border-emerald-800/40">
                <div>
                  <label className="block text-[11px] font-bold text-gray-600 dark:text-gray-300 mb-1">Min Bulk Qty ({form.unit})</label>
                  <input
                    type="number"
                    min="1"
                    value={form.minBulkOrderQty}
                    onChange={(e) => set('minBulkOrderQty', e.target.value)}
                    placeholder="100"
                    className="w-full px-3 py-1.5 text-xs rounded-lg border border-gray-200 dark:border-white/10 bg-white dark:bg-[#0D2118] text-gray-800 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-gray-600 dark:text-gray-300 mb-1">Cargo Packaging</label>
                  <select
                    value={form.handlingRequirement}
                    onChange={(e) => set('handlingRequirement', e.target.value)}
                    className="w-full px-2 py-1.5 text-xs rounded-lg border border-gray-200 dark:border-white/10 bg-white dark:bg-[#0D2118] text-gray-800 dark:text-white"
                  >
                    <option value="VENTILATED_CRATE">Ventilated Crates</option>
                    <option value="COLD_CHAIN_REFRIGERATED">Cold Chain / Reefer</option>
                    <option value="BULK_GRAIN_SACK">Bulk Grain Sacks</option>
                    <option value="STANDARD_DRY">Standard Dry Box</option>
                    <option value="FRAGILE_PERISHABLE">Fragile Produce</option>
                  </select>
                </div>
                <div className="col-span-2">
                  <label className="block text-[11px] font-bold text-gray-600 dark:text-gray-300 mb-1">Volume per {form.unit} (m³)</label>
                  <input
                    type="number"
                    step="0.001"
                    min="0.001"
                    value={(form as any).cargoVolumePerUnitM3 || '0.003'}
                    onChange={(e) => set('cargoVolumePerUnitM3', e.target.value)}
                    className="w-full px-3 py-1.5 text-xs rounded-lg border border-gray-200 dark:border-white/10 bg-white dark:bg-[#0D2118] text-gray-800 dark:text-white"
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-gray-100 dark:border-white/5 flex flex-col gap-2 shrink-0">
          {!isVerified && (
            <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-[11px] text-amber-800 dark:text-amber-300 font-medium flex items-center gap-2">
              <Lock className="w-4 h-4 shrink-0 text-amber-600" />
              <span>Public marketplace publishing is locked pending admin review. You can still save drafts.</span>
            </div>
          )}
          <div className="flex gap-3">
            <button onClick={() => handleSubmit(true)}
              className="flex-1 py-2.5 rounded-xl border border-gray-200 dark:border-white/10 text-sm font-semibold text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-white/5 transition-colors cursor-pointer">
              Save as Draft
            </button>
            <button
              onClick={() => handleSubmit(false)}
              disabled={!isVerified}
              className={`flex-1 py-2.5 rounded-xl text-sm font-bold transition-all flex items-center justify-center gap-2 ${
                !isVerified
                  ? 'bg-gray-100 dark:bg-white/10 text-gray-400 dark:text-gray-500 cursor-not-allowed border border-gray-200 dark:border-white/10'
                  : 'bg-[#1B4332] hover:bg-[#2D6A4F] text-white cursor-pointer'
              }`}>
              {!isVerified ? <Lock className="w-4 h-4" /> : <Check className="w-4 h-4" />}
              {!isVerified ? 'Publish (Locked)' : 'Publish'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────
// Image Zoom / Lightbox Modal
// ─────────────────────────────────────────────
function ZoomModal({ product, onClose }: { product: Product; onClose: () => void }) {
  const stars = product.grade === 'Grade A' ? 5 : product.grade === 'Grade B' ? 4 : 3;
  return (
    <div className="fixed inset-0 z-50 flex justify-end" onClick={onClose}>
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" />
      <div
        className="relative bg-white dark:bg-[#0D2118] shadow-2xl overflow-y-auto w-full max-w-lg h-full border-l border-gray-100 dark:border-white/10 animate-in slide-in-from-right duration-200"
        onClick={e => e.stopPropagation()}
      >
        {/* Close button */}
        <button
          onClick={onClose}
          className="absolute top-3 right-3 z-20 w-8 h-8 rounded-full bg-black/40 hover:bg-black/60 text-white flex items-center justify-center cursor-pointer transition-colors"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Full image */}
        <div className="relative w-full bg-emerald-50 dark:bg-emerald-950/30 flex items-center justify-center" style={{ height: 320 }}>
          {product.image ? (
            <Image
              src={product.image}
              alt={product.name}
              fill
              sizes="(max-width: 640px) 100vw, 512px"
              className="object-cover"
              priority
            />
          ) : (
            <Package className="w-16 h-16 text-emerald-700/40 dark:text-emerald-400/50" />
          )}
          {/* Category + Grade overlay */}
          <div className="absolute bottom-3 left-3 flex items-center gap-2">
            <span className="bg-[#1B4332] text-white text-[10px] font-bold px-2.5 py-1 rounded-full uppercase tracking-wide shadow">
              {product.category}
            </span>
            <span className="bg-white/90 text-[#1B4332] text-[10px] font-bold px-2.5 py-1 rounded-full shadow">
              {product.grade}
            </span>
          </div>
          {/* Status */}
          <span className={`absolute top-3 left-3 text-[10px] font-bold px-2.5 py-1 rounded-full ${STATUS_STYLES[product.status]}`}>
            {product.status}
          </span>
        </div>

        {/* Details */}
        <div className="p-5 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <h2 className="text-lg font-extrabold text-gray-800 dark:text-white leading-tight">{product.name}</h2>
            <span className="text-xl font-extrabold text-[#1B4332] dark:text-emerald-400 shrink-0">
              ETB {product.price}<span className="text-xs font-semibold text-gray-400">/{product.unit}</span>
            </span>
          </div>

          {/* Stars */}
          <div className="flex items-center gap-1">
            {Array.from({ length: 5 }).map((_, i) => (
              <svg key={i} className={`w-4 h-4 ${i < stars ? 'text-amber-400' : 'text-gray-200 dark:text-gray-700'}`} fill="currentColor" viewBox="0 0 20 20">
                <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z"/>
              </svg>
            ))}
            <span className="text-xs font-semibold text-gray-500 dark:text-gray-400 ml-1">{(stars - 0.2).toFixed(1)}/5</span>
          </div>

          <p className="text-sm text-gray-600 dark:text-gray-400 leading-relaxed">{product.description}</p>

          <div className="flex items-center justify-between pt-2 border-t border-gray-100 dark:border-white/5">
            <span className={`text-sm font-semibold ${product.stock === 0 ? 'text-rose-500' : 'text-emerald-600 dark:text-emerald-400'}`}>
              {product.stock === 0 ? 'Out of stock' : `${product.stock} ${product.unit} available`}
            </span>
            <span className="text-xs text-gray-400 dark:text-gray-500">{product.unit} · {product.grade}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────
// Star rating helper
// ─────────────────────────────────────────────
function Stars({ grade }: { grade: string }) {
  const count = grade === 'Grade A' ? 5 : grade === 'Grade B' ? 4 : 3;
  const rating = (count - 0.2).toFixed(1);
  return (
    <div className="flex items-center gap-0.5">
      {Array.from({ length: 5 }).map((_, i) => (
        <svg key={i} className={`w-3 h-3 ${i < count ? 'text-amber-400' : 'text-gray-200 dark:text-gray-700'}`} fill="currentColor" viewBox="0 0 20 20">
          <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z"/>
        </svg>
      ))}
      <span className="text-[10px] font-semibold text-gray-400 ml-0.5">{rating}/5</span>
    </div>
  );
}

// ─────────────────────────────────────────────
// Main Component
// ─────────────────────────────────────────────
export default function MyProductsContent({ onOpenSidebar }: { onOpenSidebar: () => void }) {
  const { user } = useAuth();
  const [verificationStatus, setVerificationStatus] = useState<'PENDING' | 'VERIFIED' | 'REJECTED' | 'SUSPENDED'>('PENDING');
  const [verificationNotice, setVerificationNotice] = useState(false);

  const loadFarmerData = React.useCallback(async () => {
    setLoadingProducts(true);
    setLoadError(null);
    try {
      const res = await onboardingApi.getStatus();
      const status = res.farmerProfile?.verificationStatus || (res.role === 'FARMER' ? 'PENDING' : 'VERIFIED');
      setVerificationStatus(status as any);
    } catch {
      if (user?.role === 'FARMER' && user?.onboardingStatus === 'PENDING_VERIFICATION') {
        setVerificationStatus('PENDING');
      } else if (user?.isVerified) {
        setVerificationStatus('VERIFIED');
      }
    }

    try {
      const [prodRes, catRes] = await Promise.all([
        farmerApi.getMyProducts(),
        buyerApi.getCategories().catch(() => null),
      ]);
      if (catRes?.data && Array.isArray(catRes.data)) {
        setCategoryOptions(
          catRes.data
            .filter((c: any) => c.id !== 'all')
            .map((c: any) => ({ id: c.id, name: c.name }))
        );
      }
      if (prodRes && prodRes.data && Array.isArray(prodRes.data) && prodRes.data.length > 0) {
        const mapped: Product[] = prodRes.data.map((l: any) => ({
          id: l.id,
          name: l.name,
          category: (l.category?.name || 'Uncategorized') as Category,
          categoryId: l.categoryId,
          price: Number(l.pricePerUnit),
          unit: (l.unit || 'kg') as Unit,
          stock: Number(l.stockQuantity),
          reservedQuantity: Number(l.reservedQuantity || 0),
          availableStock: Math.max(0, Number(l.stockQuantity) - Number(l.reservedQuantity || 0)),
          intercityEligible: Boolean(l.intercityEligible),
          minBulkOrderQty: l.minBulkOrderQty ? Number(l.minBulkOrderQty) : undefined,
          cargoVolumePerUnitM3: l.cargoVolumePerUnitM3 || 0.003,
          handlingRequirement: l.handlingRequirement || 'STANDARD_DRY',
          grade: l.qualityGrade === 'A' ? 'Grade A' : l.qualityGrade === 'B' ? 'Grade B' : l.qualityGrade === 'C' ? 'Grade C' : 'Grade A',
          status: l.status === 'ACTIVE' ? 'Active' : l.status === 'OUT_OF_STOCK' ? 'Out of Stock' : 'Draft',
          image: l.images?.[0]?.url || '',
          imagePublicId: l.images?.[0]?.publicId || undefined,
          description: l.description || '',
        }));
        setProducts(mapped);
      } else {
        setProducts([]);
      }
    } catch (err: any) {
      setProducts([]);
      setLoadError(err?.message || 'Unable to load farm products from database.');
    } finally {
      setLoadingProducts(false);
    }
  }, [user]);

  useEffect(() => {
    loadFarmerData();
  }, [loadFarmerData]);

  const isVerified = verificationStatus === 'VERIFIED';

  const [products, setProducts]       = useState<Product[]>([]);
  const [categoryOptions, setCategoryOptions] = useState<Array<{ id: string; name: string }>>([]);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [loadError, setLoadError]     = useState<string | null>(null);
  const [search, setSearch]           = useState('');
  const [catFilter, setCatFilter]     = useState('All');
  const [statusFilter, setStatus]     = useState('All');
  const [sortBy, setSortBy]           = useState<'newest' | 'price-asc' | 'price-desc' | 'stock-desc'>('newest');
  const [viewMode, setViewMode]       = useState<'grid' | 'table'>('grid');
  const [selected, setSelected]       = useState<Set<string>>(new Set());
  const [modal, setModal]             = useState<null | 'add' | Product>(null);
  const [deleteTarget, setDeleteTarget] = useState<string[] | null>(null);
  const [zoomProduct, setZoomProduct] = useState<Product | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);

  useEffect(() => {
    setPage(1);
  }, [search, catFilter, statusFilter, sortBy]);

  // ── Filter & sort ──────────────────────────
  const filtered = products.filter(p => {
    const q = search.toLowerCase();
    return (
      (p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q) || p.description.toLowerCase().includes(q)) &&
      (catFilter === 'All' || p.category === catFilter) &&
      (statusFilter === 'All' || p.status === statusFilter)
    );
  }).sort((a, b) => {
    if (sortBy === 'price-asc')   return a.price - b.price;
    if (sortBy === 'price-desc')  return b.price - a.price;
    if (sortBy === 'stock-desc')  return b.stock - a.stock;
    return 0;
  });

  // ── Selection ──────────────────────────────
  const allSelected = filtered.length > 0 && filtered.every(p => selected.has(p.id));
  const toggleAll = () => {
    const next = new Set(selected);
    if (allSelected) filtered.forEach(p => next.delete(p.id));
    else             filtered.forEach(p => next.add(p.id));
    setSelected(next);
  };
  const toggleOne = (id: string) => {
    const next = new Set(selected);
    next.has(id) ? next.delete(id) : next.add(id);
    setSelected(next);
  };

  // ── CRUD ───────────────────────────────────
  const saveProduct = async (data: Omit<Product, 'id'> & { id?: string }, draft: boolean = false) => {
    if (!draft && !isVerified) {
      setVerificationNotice(true);
      return;
    }
    if (data.id && !data.id.startsWith('local-')) {
      try {
        await farmerApi.updateProduct(data.id, {
          name: data.name,
          description: data.description,
          ...(data.categoryId ? { categoryId: data.categoryId } : { categoryId: data.category }),
          pricePerUnit: data.price,
          stockQuantity: data.stock,
          unit: data.unit,
          status: draft ? 'PAUSED' : 'ACTIVE',
          qualityGrade: data.grade.includes('A') ? 'A' : data.grade.includes('B') ? 'B' : 'C',
          intercityEligible: (data as any).intercityEligible,
          ...(data.image && (data.image.startsWith('http') || data.image.startsWith('/api/onboarding/documents/'))
            ? { imageUrl: data.image }
            : {}),
          ...(data.imagePublicId ? { imagePublicId: data.imagePublicId } : {}),
          ...((data as any).removeImage && !data.image ? { removeImage: true } : {}),
          ...((data as any).minBulkOrderQty ? { minBulkOrderQty: (data as any).minBulkOrderQty } : {}),
          ...((data as any).cargoVolumePerUnitM3 ? { cargoVolumePerUnitM3: (data as any).cargoVolumePerUnitM3 } : {}),
          ...((data as any).handlingRequirement ? { handlingRequirement: (data as any).handlingRequirement } : {}),
        } as any);
        await loadFarmerData();
      } catch (err: any) {
        setLoadError(err?.message || 'Failed to save product updates.');
      }
    } else {
      try {
        await farmerApi.createProduct({
          name: data.name,
          description: data.description,
          categoryId: data.categoryId || data.category,
          pricePerUnit: data.price,
          stockQuantity: data.stock,
          unit: data.unit,
          status: draft ? 'PAUSED' : 'ACTIVE',
          qualityGrade: data.grade.includes('A') ? 'A' : data.grade.includes('B') ? 'B' : 'C',
          intercityEligible: Boolean((data as any).intercityEligible),
          ...(data.image && (data.image.startsWith('http') || data.image.startsWith('/api/onboarding/documents/'))
            ? { imageUrl: data.image }
            : {}),
          ...(data.imagePublicId ? { imagePublicId: data.imagePublicId } : {}),
          ...((data as any).minBulkOrderQty ? { minBulkOrderQty: (data as any).minBulkOrderQty } : {}),
          ...((data as any).cargoVolumePerUnitM3 ? { cargoVolumePerUnitM3: (data as any).cargoVolumePerUnitM3 } : {}),
          ...((data as any).handlingRequirement ? { handlingRequirement: (data as any).handlingRequirement } : {}),
        } as any);
        await loadFarmerData();
      } catch (err: any) {
        setLoadError(err?.message || 'Failed to publish product listing.');
      }
    }
    setModal(null);
  };

  const doDelete = async (ids: string[]) => {
    const previousProducts = products;
    setProducts(prev => prev.filter(p => !ids.includes(p.id)));
    setSelected(prev => { const n = new Set(prev); ids.forEach(id => n.delete(id)); return n; });
    setDeleteTarget(null);
    for (const id of ids) {
      if (!id.startsWith('local-')) {
        try {
          await farmerApi.deleteProduct(id);
        } catch (err: any) {
          setProducts(previousProducts);
          setLoadError(err?.message || 'Failed to delete product.');
          break;
        }
      }
    }
  };

  const toggleStatus = async (id: string) => {
    const target = products.find(p => p.id === id);
    if (!target) return;
    const prevStatus = target.status;
    const newStatus = prevStatus === 'Active' ? 'Draft' : 'Active';
    setProducts(prev => prev.map(p =>
      p.id === id ? { ...p, status: newStatus } : p
    ));
    if (!id.startsWith('local-')) {
      try {
        await farmerApi.updateProduct(id, { status: newStatus === 'Active' ? 'ACTIVE' : 'PAUSED' });
      } catch (err: any) {
        setProducts(prev => prev.map(p =>
          p.id === id ? { ...p, status: prevStatus } : p
        ));
        setLoadError(err?.message || 'Failed to update product status.');
      }
    }
  };

  return (
    <div className="flex-1 flex flex-col overflow-hidden">

      {/* ── Top Navbar ─────────────────────────── */}
      <header className="shrink-0 bg-white dark:bg-[#0D2118] border-b border-gray-100 dark:border-white/5 px-4 sm:px-6 py-2 min-h-14 flex items-center gap-3 flex-wrap shadow-sm">
        <button onClick={onOpenSidebar} className="lg:hidden p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-white/5 text-gray-500 cursor-pointer">
          <Menu className="w-5 h-5" />
        </button>

        <div className="shrink-0">
          <h1 className="text-xl font-extrabold text-[#1B4332] dark:text-emerald-400 leading-tight">My Products</h1>
          <p className="text-[13px] text-emerald-600 dark:text-emerald-500 font-medium mt-0.5 hidden sm:block">Manage your farm&apos;s inventory and listings</p>
        </div>

        {/* Search */}
        <div className="relative flex-1 min-w-[160px] max-w-xs">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" />
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search products..."
            className="w-full pl-9 pr-4 py-2 text-sm rounded-xl border-2 border-gray-200 dark:border-white/10 bg-gray-50 dark:bg-white/5 text-gray-700 dark:text-gray-200 placeholder-gray-400 outline-none focus:border-emerald-500 transition-all" />
        </div>

        {/* Category filter */}
        <div className="relative shrink-0">
          <Filter className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400 pointer-events-none" />
          <select value={catFilter} onChange={e => setCatFilter(e.target.value)}
            className="appearance-none pl-8 pr-8 py-2 text-xs font-semibold rounded-xl border border-gray-200 dark:border-white/10 bg-gray-50 dark:bg-[#0D2118] text-gray-700 dark:text-gray-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 cursor-pointer">
            <option value="All">All Categories</option>
            {Array.from(
              new Set([
                ...categoryOptions.map(c => c.name),
                ...products.map(p => p.category).filter(Boolean),
              ])
            )
              .sort()
              .map(c => <option key={c} value={c}>{c}</option>)}
          </select>
          <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400 pointer-events-none" />
        </div>

        {/* Status filter */}
        <div className="relative shrink-0">
          <select value={statusFilter} onChange={e => setStatus(e.target.value)}
            className="appearance-none pl-3.5 pr-8 py-2 text-xs font-semibold rounded-xl border border-gray-200 dark:border-white/10 bg-gray-50 dark:bg-[#0D2118] text-gray-700 dark:text-gray-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 cursor-pointer">
            <option value="All">All Status</option>
            <option>Active</option>
            <option>Draft</option>
            <option>Out of Stock</option>
          </select>
          <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400 pointer-events-none" />
        </div>

        {/* Add button & top-right controls */}
        <div className="ml-auto shrink-0 flex items-center gap-2 sm:gap-3">
          <button
            onClick={() => {
              if (!isVerified) {
                setVerificationNotice(true);
                return;
              }
              setModal('add');
            }}
            className={`shrink-0 flex items-center gap-2 px-3 sm:px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer shadow-sm ${
              !isVerified
                ? 'bg-amber-100 hover:bg-amber-200 dark:bg-amber-950/60 dark:hover:bg-amber-900/60 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-800'
                : 'bg-[#1B4332] hover:bg-[#2D6A4F] text-white'
            }`}
            title={!isVerified ? 'Verification required to list products' : 'Add new product listing'}
          >
            {!isVerified ? <Lock className="w-4 h-4 text-amber-700 dark:text-amber-400" /> : <Plus className="w-4 h-4" />}
            <span className="hidden sm:inline">{!isVerified ? 'Add Product (Locked)' : 'Add New Product'}</span>
            <span className="sm:hidden">{!isVerified ? 'Locked' : 'Add'}</span>
          </button>
          <FarmerHeaderControls />
        </div>
      </header>

      {/* ── Scrollable Body ─────────────────────── */}
      <div className="flex-1 overflow-y-auto bg-[#F4F6F5] dark:bg-[#0B1512]">
        <div className="max-w-screen-xl mx-auto px-4 sm:px-6 py-5 space-y-4">

          {loadError && (
            <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs flex items-center justify-between gap-2">
              <span className="font-semibold">{loadError}</span>
              <button onClick={loadFarmerData} className="underline font-bold cursor-pointer shrink-0">
                Retry
              </button>
            </div>
          )}

          {loadingProducts && products.length === 0 && (
            <div className="py-12 text-center text-xs text-gray-500">Loading your farm products...</div>
          )}

          {/* Unverified Farmer Alert Banner */}
          {!isVerified && (
            <div className="bg-amber-50/90 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-amber-900 dark:text-amber-200 shadow-xs">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-900/50 flex items-center justify-center shrink-0 text-amber-600 dark:text-amber-400">
                  <Lock className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-xs sm:text-sm">
                      Product Listing Locked — Administrator Approval Required
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase bg-amber-200/70 dark:bg-amber-900/70 text-amber-900 dark:text-amber-300">
                      {verificationStatus}
                    </span>
                  </div>
                  <p className="text-xs text-amber-800/90 dark:text-amber-300/80 mt-1">
                    Your farm account is currently pending administrator verification. Creating and publishing public produce listings will be enabled as soon as your farm credentials are confirmed.
                  </p>
                </div>
              </div>

              <Link
                href="/dashboard/farmer/verification-status"
                className="px-4 py-2 rounded-xl text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white transition-colors shrink-0 shadow-xs text-center"
              >
                Track Status
              </Link>
            </div>
          )}

          {/* Control bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-[#0D2118] px-4 py-3 rounded-2xl border border-gray-100 dark:border-white/10 shadow-sm">
            <div className="flex items-center gap-3 flex-wrap">
              {/* Select all */}
              <button onClick={toggleAll} className="flex items-center gap-2 text-xs font-bold text-gray-700 dark:text-gray-200 cursor-pointer hover:text-[#1B4332] dark:hover:text-emerald-400 transition-colors">
                {allSelected
                  ? <CheckSquare className="w-4 h-4 text-[#1B4332] dark:text-emerald-400" />
                  : <Square className="w-4 h-4 text-gray-300 dark:text-gray-600" />}
                Select All
              </button>
              <span className="w-px h-4 bg-gray-200 dark:bg-white/10" />
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/60 text-[#1B4332] dark:text-emerald-300 border border-emerald-100 dark:border-emerald-800/40">
                <Sparkles className="w-3.5 h-3.5" />
                {filtered.length} Product{filtered.length !== 1 ? 's' : ''}
              </span>
              {selected.size > 0 && (
                <button onClick={() => setDeleteTarget(Array.from(selected))}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-900/20 text-rose-600 text-xs font-bold border border-rose-200 dark:border-rose-800/40 hover:bg-rose-100 transition-colors cursor-pointer">
                  <Trash2 className="w-3.5 h-3.5" /> Delete Selected ({selected.size})
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              {/* Sort */}
              <div className="relative">
                <ArrowUpDown className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400 pointer-events-none" />
                <select value={sortBy} onChange={e => setSortBy(e.target.value as typeof sortBy)}
                  className="appearance-none pl-8 pr-8 py-1.5 text-xs font-semibold rounded-xl border border-gray-200 dark:border-white/10 bg-white dark:bg-[#0D2118] text-gray-700 dark:text-gray-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 cursor-pointer">
                  <option value="newest">Newest</option>
                  <option value="price-asc">Price: Low → High</option>
                  <option value="price-desc">Price: High → Low</option>
                  <option value="stock-desc">Most Stock</option>
                </select>
                <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400 pointer-events-none" />
              </div>

              {/* View switcher */}
              <div className="flex items-center bg-gray-100 dark:bg-white/5 p-0.5 rounded-xl border border-gray-200/60 dark:border-white/5">
                <button onClick={() => setViewMode('grid')}
                  className={`p-1.5 rounded-lg transition-all cursor-pointer ${viewMode === 'grid' ? 'bg-white dark:bg-[#0D2118] text-[#1B4332] dark:text-emerald-400 shadow-sm' : 'text-gray-400 hover:text-gray-600'}`}>
                  <LayoutGrid className="w-4 h-4" />
                </button>
                <button onClick={() => setViewMode('table')}
                  className={`p-1.5 rounded-lg transition-all cursor-pointer ${viewMode === 'table' ? 'bg-white dark:bg-[#0D2118] text-[#1B4332] dark:text-emerald-400 shadow-sm' : 'text-gray-400 hover:text-gray-600'}`}>
                  <List className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          {/* ── Empty state ─────────────────────── */}
          {filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 gap-3 bg-white dark:bg-[#0D2118] rounded-2xl border border-gray-100 dark:border-white/10 shadow-sm">
              <Package className="w-14 h-14 text-gray-200 dark:text-gray-700" />
              <p className="text-base font-bold text-gray-600 dark:text-gray-300">No products found</p>
              <p className="text-xs text-gray-400">Try adjusting search or filters</p>
            </div>

          ) : viewMode === 'grid' ? (
            /* ── Card grid — vertical scroll, equal columns ── */
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
              {filtered.slice((page - 1) * pageSize, page * pageSize).map(p => (
                <div key={p.id}
                  className={`bg-white dark:bg-[#0D2118] rounded-2xl border flex flex-col overflow-hidden shadow-sm transition-all duration-200 hover:-translate-y-1 hover:shadow-md ${
                    selected.has(p.id)
                      ? 'border-[#1B4332] ring-2 ring-[#1B4332]/20'
                      : 'border-gray-100 dark:border-white/10'
                  }`}
                >
                  {/* Image */}
                  <div
                    className="relative h-[130px] bg-gray-100 dark:bg-white/5 overflow-hidden cursor-zoom-in flex items-center justify-center"
                    onClick={() => setZoomProduct(p)}
                    title="Click to zoom"
                  >
                    {p.image ? (
                      <Image src={p.image} alt={p.name} fill sizes="(max-width:640px) 50vw, (max-width:1024px) 33vw, 20vw"
                        className="object-cover hover:scale-105 transition-transform duration-500"
                        onError={e => { (e.target as HTMLImageElement).style.display = 'none'; }} />
                    ) : (
                      <Package className="w-8 h-8 text-emerald-700/40 dark:text-emerald-400/50" />
                    )}
                    {/* Category badge */}
                    <span className="absolute top-2 left-2 bg-[#1B4332] text-white text-[9px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wide">
                      {p.category}
                    </span>
                    {/* Status badge */}
                    <span className={`absolute top-2 right-2 text-[9px] font-bold px-2 py-0.5 rounded-full ${STATUS_STYLES[p.status]}`}>
                      {p.status}
                    </span>
                    {/* Checkbox */}
                    <button onClick={() => toggleOne(p.id)} className="absolute bottom-2 right-2 cursor-pointer">
                      {selected.has(p.id)
                        ? <CheckSquare className="w-4 h-4 text-[#1B4332] drop-shadow" />
                        : <Square className="w-4 h-4 text-white drop-shadow" />}
                    </button>
                  </div>

                  {/* Body */}
                  <div className="p-3 flex-1 flex flex-col gap-1.5">
                    {/* Price */}
                    <div className="flex items-baseline gap-1">
                      <span className="text-base font-extrabold text-[#1B4332] dark:text-emerald-400 leading-none">ETB {p.price}</span>
                      <span className="text-[10px] text-gray-400">/{p.unit}</span>
                    </div>
                    {/* Name */}
                    <p className="text-[13px] font-bold text-gray-800 dark:text-white leading-snug line-clamp-2">{p.name}</p>
                    {/* Stars */}
                    <Stars grade={p.grade} />
                    {/* Description */}
                    <p className="text-[11px] text-gray-500 dark:text-gray-400 line-clamp-2 leading-relaxed flex-1">{p.description}</p>
                    {/* Stock */}
                    <p className={`text-[10px] font-semibold ${p.stock === 0 ? 'text-rose-500' : 'text-emerald-600 dark:text-emerald-400'}`}>
                      {p.stock === 0 ? 'Out of stock' : `${(p as any).availableStock ?? p.stock} ${p.unit} avail.${(p as any).reservedQuantity > 0 ? ` (${(p as any).reservedQuantity} reserved)` : ''}`}
                    </p>
                    {/* Status toggle */}
                    {p.status !== 'Out of Stock' && (
                      <button onClick={() => toggleStatus(p.id)} className="flex items-center gap-1 cursor-pointer text-gray-400 hover:text-[#1B4332] dark:hover:text-emerald-400 transition-colors">
                        {p.status === 'Active'
                          ? <ToggleRight className="w-4 h-4 text-emerald-500" />
                          : <ToggleLeft className="w-4 h-4" />}
                        <span className="text-[10px] font-semibold">{p.status}</span>
                      </button>
                    )}
                  </div>

                  {/* Edit / View / Delete footer */}
                  <div className="flex items-center border-t border-gray-100 dark:border-white/5">
                    <button onClick={() => setModal(p)}
                      className="flex-1 flex items-center justify-center gap-1 py-2.5 text-[11px] font-bold text-[#1B4332] dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-900/20 transition-colors cursor-pointer">
                      <Pencil className="w-3 h-3" /> EDIT
                    </button>
                    <span className="w-px h-5 bg-gray-100 dark:bg-white/5" />
                    <button type="button" onClick={() => setZoomProduct(p)} className="flex-1 flex items-center justify-center gap-1 py-2.5 text-[11px] font-bold text-sky-500 hover:bg-sky-50 dark:hover:bg-sky-900/20 transition-colors cursor-pointer">
                      <Eye className="w-3 h-3" /> VIEW
                    </button>
                    <span className="w-px h-5 bg-gray-100 dark:bg-white/5" />
                    <button onClick={() => setDeleteTarget([p.id])}
                      className="flex-1 flex items-center justify-center gap-1 py-2.5 text-[11px] font-bold text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-900/20 transition-colors cursor-pointer">
                      <Trash2 className="w-3 h-3" /> DELETE
                    </button>
                  </div>
                </div>
              ))}
            </div>

          ) : (
            /* ── Table view ─────────────────────── */
            <div className="bg-white dark:bg-[#0D2118] rounded-2xl border border-gray-100 dark:border-white/10 shadow-sm overflow-hidden">
              <div className="grid grid-cols-[40px_2.5fr_1.2fr_1fr_1fr_1.2fr_1.4fr] px-4 py-3 text-[11px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wider bg-gray-50/70 dark:bg-white/[0.02] border-b border-gray-100 dark:border-white/5">
                <button onClick={toggleAll} className="cursor-pointer">
                  {allSelected ? <CheckSquare className="w-4 h-4 text-[#1B4332] dark:text-emerald-400" /> : <Square className="w-4 h-4 text-gray-300 dark:text-gray-600" />}
                </button>
                <span>Product</span><span>Category</span><span>Price</span><span>Stock</span><span>Status</span><span className="text-right">Actions</span>
              </div>

              {filtered.length === 0 ? (
                <div className="flex flex-col items-center py-16 gap-2">
                  <Package className="w-12 h-12 text-gray-200 dark:text-gray-700" />
                  <p className="text-sm font-semibold text-gray-400">No products found</p>
                </div>
              ) : (
                <div className="divide-y divide-gray-50 dark:divide-white/[0.04]">
                  {filtered.slice((page - 1) * pageSize, page * pageSize).map(p => (
                    <div key={p.id}
                      className={`grid grid-cols-[40px_2.5fr_1.2fr_1fr_1fr_1.2fr_1.4fr] items-center px-4 py-3.5 hover:bg-gray-50/60 dark:hover:bg-white/[0.02] transition-colors ${selected.has(p.id) ? 'bg-emerald-50/50 dark:bg-emerald-900/10' : ''}`}>
                      <button onClick={() => toggleOne(p.id)} className="cursor-pointer">
                        {selected.has(p.id) ? <CheckSquare className="w-4 h-4 text-[#1B4332] dark:text-emerald-400" /> : <Square className="w-4 h-4 text-gray-300 dark:text-gray-600" />}
                      </button>
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-xl overflow-hidden bg-gray-100 dark:bg-white/5 shrink-0 border border-gray-100 dark:border-white/5 flex items-center justify-center">
                          {p.image ? (
                            <Image src={p.image} alt={p.name} width={40} height={40} className="w-full h-full object-cover" onError={e => { (e.target as HTMLImageElement).style.display = 'none'; }} />
                          ) : (
                            <Package className="w-4 h-4 text-emerald-700/50 dark:text-emerald-400/60" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-gray-800 dark:text-white truncate">{p.name}</p>
                          <p className="text-[10px] text-gray-400">{p.grade}</p>
                        </div>
                      </div>
                      <span className="text-xs text-gray-600 dark:text-gray-400 truncate">{p.category}</span>
                      <span className="text-xs font-semibold text-gray-800 dark:text-gray-200">ETB {p.price}/{p.unit}</span>
                      <span className={`text-xs font-semibold ${p.stock === 0 ? 'text-rose-500' : 'text-gray-700 dark:text-gray-300'}`}>
                        {p.stock === 0 ? '—' : `${p.stock} ${p.unit}`}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span className={`inline-flex px-2.5 py-0.5 rounded-full text-[10px] font-bold ${STATUS_STYLES[p.status]}`}>{p.status}</span>
                        {p.status !== 'Out of Stock' && (
                          <button onClick={() => toggleStatus(p.id)} className="cursor-pointer text-gray-400 hover:text-[#1B4332] transition-colors">
                            {p.status === 'Active' ? <ToggleRight className="w-4 h-4 text-emerald-500" /> : <ToggleLeft className="w-4 h-4" />}
                          </button>
                        )}
                      </div>
                      <div className="flex items-center justify-end gap-1">
                        <button onClick={() => setModal(p)} className="p-1.5 rounded-lg hover:bg-emerald-50 dark:hover:bg-emerald-900/20 text-gray-400 hover:text-emerald-600 transition-colors cursor-pointer"><Pencil className="w-3.5 h-3.5" /></button>
                        <button type="button" onClick={() => setZoomProduct(p)} className="p-1.5 rounded-lg hover:bg-sky-50 dark:hover:bg-sky-900/20 text-gray-400 hover:text-sky-600 transition-colors cursor-pointer" aria-label="View product"><Eye className="w-3.5 h-3.5" /></button>
                        <button onClick={() => setDeleteTarget([p.id])} className="p-1.5 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-900/20 text-gray-400 hover:text-rose-600 transition-colors cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Footer count */}
              <div className="px-5 py-3 border-t border-gray-100 dark:border-white/5 bg-gray-50/50 dark:bg-white/[0.01]">
                <span className="text-[11px] text-gray-400">{filtered.length} product{filtered.length !== 1 ? 's' : ''} total</span>
              </div>
            </div>
          )}

          <div className="bg-white dark:bg-[#0D2118] rounded-2xl border border-gray-100 dark:border-white/10 shadow-sm overflow-hidden">
            <PaginationBar
              page={page}
              totalPages={Math.max(1, Math.ceil(filtered.length / pageSize))}
              totalItems={filtered.length}
              pageSize={pageSize}
              loading={loadingProducts}
              itemLabel="products"
              onPageChange={setPage}
              onPageSizeChange={(nextSize) => {
                setPage(1);
                setPageSize(nextSize);
              }}
            />
          </div>

          <div className="h-4" />
        </div>
      </div>

      {/* ── Modals ──────────────────────────────── */}
      {modal !== null && (
        <ProductModal
          initial={modal !== 'add' ? (modal as Product) : undefined}
          isVerified={isVerified}
          categoryOptions={categoryOptions}
          onSave={saveProduct}
          onClose={() => setModal(null)}
        />
      )}
      {verificationNotice && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => setVerificationNotice(false)} />
          <div className="relative bg-white dark:bg-[#0D2118] h-full shadow-2xl p-6 sm:p-8 w-full max-w-md border-l border-amber-200 dark:border-amber-900/50 text-center space-y-4 flex flex-col justify-center animate-in slide-in-from-right duration-200">
            <div className="w-16 h-16 rounded-2xl bg-amber-100 dark:bg-amber-950/80 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto border border-amber-200 dark:border-amber-800">
              <Lock className="w-8 h-8" />
            </div>
            <div className="space-y-2">
              <h3 className="text-lg font-black text-gray-900 dark:text-white">Product Listing Requires Verification</h3>
              <p className="text-xs sm:text-sm text-gray-600 dark:text-gray-300 leading-relaxed">
                Your farm registration has been submitted and is currently awaiting administrator review. Only verified farmers can publish produce and accept purchase orders on AgriMarket.
              </p>
            </div>
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/40 text-xs text-amber-800 dark:text-amber-300 font-medium text-left">
              💡 Tip: Review and track your uploaded Kebele ID or Land Certificate in the verification portal.
            </div>
            <div className="flex gap-3 pt-2">
              <button
                onClick={() => setVerificationNotice(false)}
                className="flex-1 py-2.5 rounded-xl border border-gray-200 dark:border-white/10 text-xs font-bold text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-white/5 transition-colors cursor-pointer"
              >
                Dismiss
              </button>
              <Link
                href="/dashboard/farmer/verification-status"
                className="flex-1 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold flex items-center justify-center transition-colors shadow-xs"
              >
                View Status
              </Link>
            </div>
          </div>
        </div>
      )}
      {deleteTarget && (
        <DeleteModal
          names={deleteTarget.map(id => products.find(p => p.id === id)?.name ?? id)}
          onConfirm={() => doDelete(deleteTarget)}
          onCancel={() => setDeleteTarget(null)}
        />
      )}
      {zoomProduct && (
        <ZoomModal product={zoomProduct} onClose={() => setZoomProduct(null)} />
      )}
    </div>
  );
}
