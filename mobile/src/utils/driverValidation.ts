import {
  CashReconciliation,
  DeliveryOffer,
  WorkerIncidentReasonCode,
} from '../types';

export const WORKER_INCIDENT_REASONS: readonly {
  value: WorkerIncidentReasonCode;
  label: string;
}[] = [
  { value: 'FARMER_UNAVAILABLE', label: 'Farmer unavailable' },
  { value: 'BUYER_UNAVAILABLE', label: 'Buyer unreachable' },
  { value: 'ADDRESS_INACCESSIBLE', label: 'Road / access blocked' },
  { value: 'QUANTITY_MISMATCH', label: 'Quantity mismatch' },
  { value: 'DAMAGED_GOODS', label: 'Damaged produce' },
  { value: 'VEHICLE_BREAKDOWN', label: 'Vehicle breakdown' },
  { value: 'BUYER_REFUSED', label: 'Buyer refused order' },
  { value: 'OTHER', label: 'Other issue' },
];

export const COD_PAYMENT_SERVICES = [
  { value: 'Telebirr', label: 'Telebirr' },
  { value: 'CBE Birr', label: 'CBE Birr' },
  { value: 'Bank Deposit', label: 'CBE Bank' },
  { value: 'Awash Bank', label: 'Awash Bank' },
] as const;

export const VEHICLE_TYPE_OPTIONS = [
  { value: 'BICYCLE', label: 'Bicycle' },
  { value: 'MOTORCYCLE', label: 'Motorcycle' },
  { value: 'THREE_WHEELER', label: 'Bajaj (3-Wheeler)' },
  { value: 'PICKUP_TRUCK', label: 'Pickup Truck' },
  { value: 'TRUCK', label: 'Heavy Truck' },
] as const;

export const INTERCITY_ACTIVE_STATUSES = [
  'SCHEDULED',
  'PICKUP_IN_PROGRESS',
  'LOADING',
  'READY_FOR_DISPATCH',
  'IN_TRANSIT',
  'ARRIVED',
  'UNLOADING',
] as const;

export const NEXT_SHIPMENT_MILESTONE: Record<string, { status: string; label: string } | null> = {
  SCHEDULED: { status: 'PICKUP_IN_PROGRESS', label: 'Dispatch to Farm Gate' },
  PICKUP_IN_PROGRESS: { status: 'LOADING', label: 'Arrive & Begin Loading' },
  LOADING: { status: 'READY_FOR_DISPATCH', label: 'Seal Cargo & Dispatch' },
  READY_FOR_DISPATCH: { status: 'IN_TRANSIT', label: 'Start Highway Transit' },
  IN_TRANSIT: { status: 'ARRIVED', label: 'Arrive at Destination Hub' },
  ARRIVED: { status: 'UNLOADING', label: 'Begin Offloading & Scale Check' },
  UNLOADING: null,
};

/**
 * Compute remaining offer acceptance seconds from server `expiresAt` or `secondsLeft`.
 */
export function computeOfferSecondsLeft(offer: DeliveryOffer, nowMs = Date.now()): number {
  if (offer.expiresAt) {
    const expMs = new Date(offer.expiresAt).getTime();
    if (!Number.isNaN(expMs)) {
      return Math.max(0, Math.floor((expMs - nowMs) / 1000));
    }
  }
  if (typeof offer.secondsLeft === 'number' && Number.isFinite(offer.secondsLeft)) {
    return Math.max(0, Math.floor(offer.secondsLeft));
  }
  return 0;
}

export function formatOfferCountdown(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/**
 * Validate Proof of Delivery fields before calling `PATCH /api/worker/deliveries/:jobId/status`.
 */
export function validatePodSubmission(input: {
  otpCode: string;
  proofPhotoUrl?: string | null;
  notes: string;
  isCod: boolean;
  cashConfirmed: boolean;
  totalAmount?: number | string | null;
  buyerName?: string | null;
}): string | null {
  const code = input.otpCode.trim();
  const hasPhoto = Boolean(input.proofPhotoUrl);
  const notes = input.notes.trim();

  if (!code && !hasPhoto && notes.length < 4) {
    return 'Provide the buyer OTP code, upload a delivery proof photo, or enter handover notes.';
  }
  if (code && !/^\d{4,8}$/.test(code)) {
    return 'Delivery verification OTP should contain 4 to 8 digits.';
  }
  if (input.isCod && !input.cashConfirmed) {
    const amountLabel = Number(input.totalAmount || 0).toLocaleString();
    return `Confirm you collected ETB ${amountLabel} in cash from ${input.buyerName || 'the buyer'}.`;
  }
  return null;
}

/**
 * Compute selected COD remittance total & validate remittance form.
 */
export function computeCodSelectedTotal(
  records: CashReconciliation[],
  selectedIds: string[]
): number {
  const picked = new Set(selectedIds);
  return records
    .filter((r) => picked.has(r.id))
    .reduce((sum, r) => sum + Number(r.amount ?? r.total ?? r.codCollected ?? 0), 0);
}

export function validateCodRemittance(input: {
  selectedIds: string[];
  paymentService: string;
  referenceNumber: string;
}): string | null {
  if (!input.selectedIds.length) {
    return 'Select at least one pending COD record to remit.';
  }
  if (!input.paymentService.trim()) {
    return 'Select a remittance payment channel.';
  }
  if (input.referenceNumber.trim().length < 3) {
    return 'Enter the deposit slip or transaction reference number.';
  }
  return null;
}

/**
 * Format delivery OTP backend rejection status codes into actionable driver guidance.
 */
export function formatOtpErrorGuidance(status: number | undefined, fallbackMessage: string): {
  title: string;
  message: string;
  lockedOut: boolean;
  expired: boolean;
} {
  if (status === 410) {
    return {
      title: 'OTP Expired',
      message:
        'This delivery OTP has expired. Ask the buyer to tap "Refresh Expired OTP" on their Order Detail screen and read the new 6-digit code.',
      lockedOut: false,
      expired: true,
    };
  }
  if (status === 429) {
    return {
      title: 'OTP Attempts Locked',
      message:
        'Maximum verification attempts reached for this delivery. Contact Dispatch Support or ask the buyer to refresh their OTP from Order Details.',
      lockedOut: true,
      expired: false,
    };
  }
  return {
    title: 'Verification Failed',
    message: fallbackMessage,
    lockedOut: false,
    expired: false,
  };
}
