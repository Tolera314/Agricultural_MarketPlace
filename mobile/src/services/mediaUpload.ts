export const MAX_AVATAR_BYTES = 3 * 1024 * 1024;
export const MAX_MEDIA_BYTES = 5 * 1024 * 1024;

export const ALLOWED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

export const ALLOWED_DOCUMENT_MIMES = new Set([
  ...ALLOWED_IMAGE_MIMES,
  'application/pdf',
]);

export interface MediaAssetInput {
  uri: string;
  fileName?: string | null;
  name?: string | null;
  mimeType?: string | null;
  fileSize?: number | null;
}

export interface MediaValidationOptions {
  maxBytes?: number;
  allowPdf?: boolean;
  label?: string;
}

export function validateMediaAsset(
  asset: Pick<MediaAssetInput, 'fileSize' | 'mimeType'>,
  opts: MediaValidationOptions = {}
): string | null {
  const maxBytes = opts.maxBytes ?? MAX_MEDIA_BYTES;
  const maxMb = Math.round((maxBytes / (1024 * 1024)) * 10) / 10;
  const label = opts.label || 'File';

  if (typeof asset.fileSize === 'number' && asset.fileSize > maxBytes) {
    return `${label} must be ${maxMb} MB or smaller.`;
  }

  if (asset.mimeType) {
    const normalized = asset.mimeType.toLowerCase().split(';')[0].trim();
    const allowed = opts.allowPdf ? ALLOWED_DOCUMENT_MIMES : ALLOWED_IMAGE_MIMES;
    if (!allowed.has(normalized)) {
      return opts.allowPdf
        ? 'Only JPEG, PNG, WebP images or PDF files are supported.'
        : 'Only JPEG, PNG, or WebP images are supported.';
    }
  }

  return null;
}

export function inferUploadMetadata(
  asset: MediaAssetInput,
  prefix = 'upload'
): { uri: string; name: string; type: string } {
  const rawName = (asset.fileName || asset.name || '').trim();
  const normalizedMime = asset.mimeType?.toLowerCase().split(';')[0].trim();

  let ext = 'jpg';
  if (normalizedMime === 'image/png') ext = 'png';
  else if (normalizedMime === 'image/webp') ext = 'webp';
  else if (normalizedMime === 'application/pdf') ext = 'pdf';
  else if (rawName.includes('.')) {
    const candidate = rawName.split('.').pop()?.toLowerCase();
    if (candidate && /^[a-z0-9]{2,5}$/.test(candidate)) ext = candidate;
  }

  const safeName = rawName && rawName.includes('.') ? rawName : `${prefix}-${Date.now()}.${ext}`;
  const mime =
    normalizedMime ||
    (ext === 'png'
      ? 'image/png'
      : ext === 'webp'
      ? 'image/webp'
      : ext === 'pdf'
      ? 'application/pdf'
      : 'image/jpeg');

  return {
    uri: asset.uri,
    name: safeName,
    type: mime,
  };
}
