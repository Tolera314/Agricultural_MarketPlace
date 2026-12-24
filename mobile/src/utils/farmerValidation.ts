import { ActivityCategory, FarmerEarningsTransaction } from '../types';

export const PRODUCT_UNIT_OPTIONS = [
  { value: 'kg', label: 'kg' },
  { value: 'quintal', label: 'quintal' },
  { value: 'ton', label: 'ton' },
  { value: 'liter', label: 'liter' },
  { value: 'piece', label: 'piece' },
  { value: 'bunch', label: 'bunch' },
  { value: 'crate', label: 'crate' },
] as const;

export const QUALITY_GRADE_OPTIONS = [
  { value: 'A', label: 'Grade A' },
  { value: 'B', label: 'Grade B' },
  { value: 'C', label: 'Grade C' },
  { value: 'UNGRADED', label: 'Ungraded' },
] as const;

export const LISTING_STATUS_OPTIONS = [
  { value: 'ACTIVE', label: 'Active' },
  { value: 'PAUSED', label: 'Paused' },
  { value: 'OUT_OF_STOCK', label: 'Out of Stock' },
] as const;

export const HANDLING_REQUIREMENT_OPTIONS = [
  { value: 'STANDARD_DRY', label: 'Standard Dry' },
  { value: 'VENTILATED_CRATE', label: 'Ventilated Crate' },
  { value: 'COLD_CHAIN_REFRIGERATED', label: 'Cold Chain' },
  { value: 'FRAGILE_PERISHABLE', label: 'Fragile Perishable' },
  { value: 'BULK_GRAIN_SACK', label: 'Bulk Grain Sack' },
] as const;

export const FARMER_ACTIVITY_CATEGORIES: readonly {
  value: ActivityCategory;
  label: string;
}[] = [
  { value: 'HARVESTING', label: 'Harvesting' },
  { value: 'PLANTING', label: 'Planting' },
  { value: 'IRRIGATION', label: 'Irrigation' },
  { value: 'CROP_MANAGEMENT', label: 'Crop Care' },
  { value: 'FERTILIZING', label: 'Fertilizing' },
  { value: 'PRODUCT_PREPARATION', label: 'Packing' },
  { value: 'LAND_PREPARATION', label: 'Land Prep' },
  { value: 'PROGRESS', label: 'Growth' },
  { value: 'GENERAL', label: 'Farm Update' },
];

export const CARGO_CONDITION_OPTIONS = [
  { value: 'PRIME_HARVEST', label: 'Prime Harvest' },
  { value: 'GOOD', label: 'Good / Standard' },
  { value: 'SATISFACTORY', label: 'Satisfactory' },
  { value: 'DAMAGED', label: 'Minor Damage' },
] as const;

export const PAYOUT_DESTINATIONS = [
  { value: 'Telebirr', label: 'Telebirr Wallet' },
  { value: 'CBE', label: 'CBE Bank' },
  { value: 'Bank Transfer', label: 'Other Bank Transfer' },
] as const;

export function normalizeQualityGrade(raw?: string | null): 'A' | 'B' | 'C' | 'UNGRADED' {
  const upper = String(raw || '').trim().toUpperCase();
  if (upper === 'A' || upper === 'GRADE A') return 'A';
  if (upper === 'B' || upper === 'GRADE B') return 'B';
  if (upper === 'C' || upper === 'GRADE C') return 'C';
  return 'UNGRADED';
}

export function validateProductForm(input: {
  name: string;
  pricePerUnit: string | number;
  stockQuantity: string | number;
  minOrderQty?: string | number;
  intercityEligible?: boolean;
  minBulkOrderQty?: string | number;
  cargoVolumePerUnitM3?: string | number;
}): string | null {
  if (!input.name.trim()) return 'Product name is required.';
  const price = Number(input.pricePerUnit);
  if (!Number.isFinite(price) || price <= 0) return 'Enter a positive price per unit.';
  const stock = Number(input.stockQuantity);
  if (!Number.isFinite(stock) || stock < 0) return 'Available stock cannot be negative.';
  if (input.minOrderQty !== undefined && String(input.minOrderQty).trim() !== '') {
    const minQ = Number(input.minOrderQty);
    if (!Number.isFinite(minQ) || minQ <= 0) return 'Minimum order quantity must be positive.';
  }
  if (input.intercityEligible) {
    if (input.minBulkOrderQty !== undefined && String(input.minBulkOrderQty).trim() !== '') {
      const bulkMin = Number(input.minBulkOrderQty);
      if (!Number.isFinite(bulkMin) || bulkMin <= 0) {
        return 'Minimum bulk order quantity must be positive.';
      }
    }
    if (input.cargoVolumePerUnitM3 !== undefined && String(input.cargoVolumePerUnitM3).trim() !== '') {
      const vol = Number(input.cargoVolumePerUnitM3);
      if (!Number.isFinite(vol) || vol <= 0) {
        return 'Cargo volume per unit (m³) must be positive.';
      }
    }
  }
  return null;
}

export function validatePostComposer(input: {
  contentType: 'TEXT' | 'IMAGE';
  textContent: string;
  hasImage: boolean;
}): string | null {
  const cleaned = input.textContent.trim();
  if (input.contentType === 'TEXT' && !cleaned) {
    return 'Write a farm update before publishing.';
  }
  if (input.contentType === 'IMAGE' && !input.hasImage) {
    return 'Select or capture a farm photo to publish a photo update.';
  }
  if (cleaned.length > 1500) {
    return 'Post caption must be 1,500 characters or fewer.';
  }
  return null;
}

export function validateGateHandover(input: {
  collectedQuantityKg: string | number;
  packageCount: string | number;
  farmerConfirmed: boolean;
}): string | null {
  const qty = Number(input.collectedQuantityKg);
  if (!Number.isFinite(qty) || qty <= 0) {
    return 'Enter actual net loaded weight in kg (> 0).';
  }
  const pkgs = Number(input.packageCount);
  if (!Number.isInteger(pkgs) || pkgs < 1) {
    return 'Enter a valid crate/sack count (at least 1).';
  }
  if (!input.farmerConfirmed) {
    return 'Confirm physical scale loading handover before submitting.';
  }
  return null;
}

export function validateWithdrawal(input: {
  amount: string | number;
  availableBalance: number;
  destination: string;
  accountNumber?: string;
}): string | null {
  const amt = Number(input.amount);
  if (!Number.isFinite(amt) || amt <= 0) {
    return 'Enter a valid positive withdrawal amount.';
  }
  if (amt > input.availableBalance + 0.001) {
    return `Requested amount exceeds available balance (ETB ${input.availableBalance.toLocaleString()}).`;
  }
  if (!input.destination.trim()) {
    return 'Select a payout destination.';
  }
  if (input.accountNumber !== undefined && input.accountNumber.trim().length < 4) {
    return 'Enter your Telebirr phone number or bank account number.';
  }
  return null;
}

export function formatEarningsCsvStatement(
  transactions: FarmerEarningsTransaction[],
  summary: { availableBalance?: number; pendingSettlement?: number; lifetimeRevenue?: number } = {}
): string {
  const header = [
    'AgriMarket Farmer Earnings Statement',
    `Available Balance: ETB ${Number(summary.availableBalance ?? 0).toLocaleString()}`,
    `Pending Settlement: ETB ${Number(summary.pendingSettlement ?? 0).toLocaleString()}`,
    `Lifetime Revenue: ETB ${Number(summary.lifetimeRevenue ?? 0).toLocaleString()}`,
    '',
    'ID,Type,Order/Reference,Date,Amount,Status',
  ];
  const rows = transactions.map((t) =>
    [
      `"${t.id || ''}"`,
      `"${t.type || 'Transaction'}"`,
      `"${t.orderId || ''}"`,
      `"${t.date || ''}"`,
      `"${t.amount || `ETB ${Number(t.rawAmount ?? 0)}`}"`,
      `"${t.status || ''}"`,
    ].join(',')
  );
  return [...header, ...rows].join('\n');
}
