import type { UploadApiResponse, UploadApiOptions } from 'cloudinary';
import crypto from 'crypto';
import cloudinary, { isCloudinaryConfigured, configureCloudinary } from '../config/cloudinary.js';
import { FileUploadError, ServiceUnavailableError } from '../utils/errors.js';

export interface UploadedAssetResult {
  publicId: string;
  secureUrl: string;
  format: string;
  bytes: number;
  resourceType: string;
  createdAt: string;
}

export interface CloudinaryMediaItem {
  publicId: string;
  secureUrl: string;
  format: string;
  bytes: number;
  width?: number | undefined;
  height?: number | undefined;
  folder: string;
  createdAt: string;
}

export interface ValidateFileOptions {
  allowedMimes?: string[];
  maxSizeBytes?: number;
  fieldName?: string;
}

/**
 * Resilient In-Memory Asset Cache for testing, CI, and environments without Cloudinary credentials.
 */
export const inMemoryAssetStore = new Map<
  string,
  { buffer: Buffer; mime: string; bytes: number; createdAt: string }
>();

/** In-memory media storage is strictly restricted to non-production test/offline runs. */
export function isMemoryMediaFallbackAllowed(): boolean {
  return process.env.NODE_ENV !== 'production' && process.env.ALLOW_MEMORY_MEDIA_FALLBACK !== 'false';
}

/**
 * Inspects binary magic numbers (file header signatures) directly from the Buffer
 * to prevent MIME spoofing, disguised binaries, or corrupted uploads.
 */
export function detectMimeFromBuffer(buffer: Buffer): string | null {
  if (!buffer || buffer.length < 4) return null;

  // 1. JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }

  // 2. PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }

  // 3. WebP: RIFF (bytes 0..3) ... WEBP (bytes 8..11)
  if (
    buffer.length >= 12 &&
    buffer[0] === 0x52 && // R
    buffer[1] === 0x49 && // I
    buffer[2] === 0x46 && // F
    buffer[3] === 0x46 && // F
    buffer[8] === 0x57 && // W
    buffer[9] === 0x45 && // E
    buffer[10] === 0x42 && // B
    buffer[11] === 0x50 // P
  ) {
    return 'image/webp';
  }

  // 4. PDF: %PDF- (25 50 44 46 2D)
  if (
    buffer.length >= 5 &&
    buffer[0] === 0x25 && // %
    buffer[1] === 0x50 && // P
    buffer[2] === 0x44 && // D
    buffer[3] === 0x46 && // F
    buffer[4] === 0x2d // -
  ) {
    return 'application/pdf';
  }

  return null;
}

/**
 * Validates file buffer size and authentic magic bytes.
 */
export function validateFileBuffer(
  buffer: Buffer,
  originalName: string,
  declaredMimeType: string,
  options: ValidateFileOptions = {}
): string {
  const fieldName = options.fieldName || 'file';
  const maxSize = options.maxSizeBytes || 5 * 1024 * 1024; // 5 MB default
  const allowedMimes = options.allowedMimes || [
    'image/jpeg',
    'image/png',
    'image/webp',
    'application/pdf',
  ];

  if (!buffer || buffer.length === 0) {
    throw new FileUploadError('The uploaded file is empty.', 'EMPTY_FILE', fieldName);
  }

  if (buffer.length > maxSize) {
    throw new FileUploadError(
      `File exceeds the ${Math.round(maxSize / (1024 * 1024))} MB size limit.`,
      'FILE_TOO_LARGE',
      fieldName
    );
  }

  const detectedMime = detectMimeFromBuffer(buffer);
  if (!detectedMime) {
    throw new FileUploadError(
      'Unrecognized or corrupted file format. Only JPEG, PNG, WebP, and PDF documents are supported.',
      'INVALID_FILE_SIGNATURE',
      fieldName
    );
  }

  if (!allowedMimes.includes(detectedMime)) {
    throw new FileUploadError(
      `Unsupported file type (${detectedMime}). Allowed formats: ${allowedMimes.join(', ')}.`,
      'UNSUPPORTED_FILE_TYPE',
      fieldName
    );
  }

  return detectedMime;
}

/**
 * Uploads a memory buffer directly to Cloudinary without writing to local disk.
 * Falls back safely to resilient in-memory asset caching if Cloudinary credentials
 * are not present in the current runtime environment (e.g. CI runners or local dev).
 */
export async function uploadToCloudinary(
  buffer: Buffer,
  options: {
    folder: string;
    publicId?: string;
    resourceType?: 'image' | 'raw' | 'auto';
    tags?: string[];
  }
): Promise<UploadedAssetResult> {
  const detectedMime = detectMimeFromBuffer(buffer);
  const isPdf = detectedMime === 'application/pdf';
  const format: string = isPdf ? 'pdf' : (detectedMime?.split('/')[1] || 'jpg');
  const safeId = options.publicId || `${Date.now()}-${crypto.randomUUID()}`;
  const fullPublicId = `${options.folder}/${safeId}`;

  // 1. Live Cloudinary upload if configured
  if (isCloudinaryConfigured()) {
    configureCloudinary();
    const uploadOptions: UploadApiOptions = {
      folder: options.folder,
      resource_type: options.resourceType || 'auto',
      tags: options.tags || ['agrimarket'],
      overwrite: true,
    };

    if (options.publicId) {
      uploadOptions.public_id = options.publicId;
    }

    return new Promise((resolve, reject) => {
      const uploadStream = cloudinary.uploader.upload_stream(
        uploadOptions,
        (error?: any, result?: UploadApiResponse) => {
          if (error || !result) {
            if (!isMemoryMediaFallbackAllowed()) {
              return reject(
                new ServiceUnavailableError(
                  'Media storage service could not complete the upload. Please try again shortly.',
                  'CLOUDINARY_UPLOAD_FAILED'
                )
              );
            }
            console.warn('[Cloudinary Warning] Upload failed, falling back to memory buffer:', error?.message);
            inMemoryAssetStore.set(fullPublicId, {
              buffer,
              mime: detectedMime || 'application/octet-stream',
              bytes: buffer.length,
              createdAt: new Date().toISOString(),
            });
            return resolve({
              publicId: fullPublicId,
              secureUrl: `/api/onboarding/documents/${safeId}.${format}`,
              format,
              bytes: buffer.length,
              resourceType: options.resourceType || (isPdf ? 'raw' : 'image'),
              createdAt: new Date().toISOString(),
            });
          }

          resolve({
            publicId: result.public_id,
            secureUrl: result.secure_url,
            format: result.format || result.resource_type,
            bytes: result.bytes,
            resourceType: result.resource_type,
            createdAt: result.created_at,
          });
        }
      );

      uploadStream.end(buffer);
    });
  }

  if (!isMemoryMediaFallbackAllowed()) {
    throw new ServiceUnavailableError(
      'Media upload storage is not configured in this production environment.',
      'CLOUDINARY_NOT_CONFIGURED'
    );
  }

  // 2. Resilient In-Memory Buffer Fallback (for CI, test, or environments without live cloud credentials)
  inMemoryAssetStore.set(fullPublicId, {
    buffer,
    mime: detectedMime || 'application/octet-stream',
    bytes: buffer.length,
    createdAt: new Date().toISOString(),
  });

  return {
    publicId: fullPublicId,
    secureUrl: `/api/onboarding/documents/${safeId}.${format}`,
    format,
    bytes: buffer.length,
    resourceType: options.resourceType || (isPdf ? 'raw' : 'image'),
    createdAt: new Date().toISOString(),
  };
}

/**
 * Safely deletes an asset from Cloudinary or in-memory cache by its publicId.
 */
export function resolveRealMediaUrl(url?: string | null): string | null {
  const trimmed = typeof url === 'string' ? url.trim() : '';
  if (!trimmed || trimmed.startsWith('/images/')) {
    return null;
  }
  return trimmed;
}

export function extractCloudinaryPublicId(url: string | null | undefined): string | null {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  const match = trimmed.match(
    /^https?:\/\/res\.cloudinary\.com\/[^/]+\/(?:image|raw|video)\/upload\/(?:[^/]+\/)*?(?:v\d+\/)?(.+?)\.[a-z0-9]+(?:\?.*)?$/i
  );
  if (!match || !match[1]) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}

export async function deleteFromCloudinary(
  publicId: string,
  resourceType: 'image' | 'raw' | 'video' = 'image'
): Promise<{ success: boolean; result: string }> {
  if (!publicId) {
    return { success: false, result: 'empty_id' };
  }

  if (inMemoryAssetStore.has(publicId)) {
    inMemoryAssetStore.delete(publicId);
    return { success: true, result: 'ok' };
  }

  if (!isCloudinaryConfigured()) {
    return { success: true, result: 'ok' };
  }

  try {
    configureCloudinary();
    return await new Promise<{ success: boolean; result: string }>((resolve) => {
      cloudinary.uploader.destroy(
        publicId,
        {
          resource_type: resourceType,
          invalidate: true,
        },
        (error: any, res: any) => {
          if (error) {
            console.warn(`[Cloudinary Warning] Failed to delete asset ${publicId}:`, error?.message || error);
            resolve({ success: false, result: error?.message || 'error' });
          } else {
            const isSuccess = res?.result === 'ok' || res?.result === 'not found';
            resolve({
              success: isSuccess,
              result: res?.result || 'ok',
            });
          }
        }
      );
    });
  } catch (err: any) {
    console.warn(`[Cloudinary Warning] Failed to delete asset ${publicId}:`, err?.message || err);
    return { success: false, result: err?.message || 'error' };
  }
}

/**
 * Replaces an existing asset:
 * 1. Uploads the new asset to Cloudinary or memory first.
 * 2. If successful and oldPublicId was provided, safely deletes the old asset.
 */
export async function replaceCloudinaryAsset(
  oldPublicId: string | null | undefined,
  newBuffer: Buffer,
  options: {
    folder: string;
    publicId?: string;
    resourceType?: 'image' | 'raw' | 'auto';
    tags?: string[];
  }
): Promise<UploadedAssetResult> {
  // 1. Upload new asset
  const uploaded = await uploadToCloudinary(newBuffer, options);

  // 2. Best-effort deletion of previous asset after new upload succeeded
  if (oldPublicId && oldPublicId !== uploaded.publicId) {
    deleteFromCloudinary(oldPublicId, (options.resourceType as any) || 'image').catch((err) => {
      console.warn(`[Cloudinary Warning] Background deletion of old asset ${oldPublicId} failed:`, err?.message);
    });
  }

  return uploaded;
}

/**
 * Generates a signed, time-limited private delivery URL for sensitive verification documents.
 */
export function generateSignedDeliveryUrl(
  publicId: string,
  options: {
    format?: string;
    resourceType?: 'image' | 'raw';
    expiresInSeconds?: number;
  } = {}
): string {
  if (!isCloudinaryConfigured()) {
    const filename = publicId.split('/').pop() || publicId;
    return `/api/onboarding/documents/${filename}`;
  }

  configureCloudinary();
  const expiresInSeconds = options.expiresInSeconds || 3600; // 1 hour
  const expiresAt = Math.floor(Date.now() / 1000) + expiresInSeconds;

  return cloudinary.utils.private_download_url(publicId, options.format || 'jpg', {
    resource_type: options.resourceType || 'image',
    type: 'upload',
    expires_at: expiresAt,
  });
}

const PUBLIC_MEDIA_FOLDER_MAP = {
  about: 'agrimarket/about',
  avatars: 'agrimarket/avatars',
  categories: 'agrimarket/categories',
  products: 'agrimarket/products',
  posts: 'agrimarket/posts',
} as const;

export type PublicMediaFolderKey = keyof typeof PUBLIC_MEDIA_FOLDER_MAP;

export function resolveSafePublicMediaFolder(folder?: string | null): string {
  const key = (folder || 'about').trim().toLowerCase() as PublicMediaFolderKey;
  return PUBLIC_MEDIA_FOLDER_MAP[key] || PUBLIC_MEDIA_FOLDER_MAP.about;
}

/**
 * Lists safe, non-sensitive public image assets stored in Cloudinary
 * (excluding private KYC verification documents and test scratch assets).
 */
export async function listPublicCloudinaryMedia(options: {
  folder?: string | undefined;
  maxResults?: number | undefined;
} = {}): Promise<CloudinaryMediaItem[]> {
  if (!isCloudinaryConfigured()) {
    return [];
  }

  configureCloudinary();
  const requestedFolder = (options.folder || 'all').trim().toLowerCase();
  const maxResults = Math.min(100, Math.max(1, Number(options.maxResults || 60)));

  const allowedPrefixes = Object.values(PUBLIC_MEDIA_FOLDER_MAP);
  const queryPrefix =
    requestedFolder !== 'all' && requestedFolder in PUBLIC_MEDIA_FOLDER_MAP
      ? PUBLIC_MEDIA_FOLDER_MAP[requestedFolder as PublicMediaFolderKey]
      : 'agrimarket/';

  try {
    const response = await cloudinary.api.resources({
      type: 'upload',
      resource_type: 'image',
      prefix: queryPrefix,
      max_results: maxResults,
    });

    const resources = Array.isArray(response?.resources) ? response.resources : [];
    return resources
      .filter((r: any) => {
        const publicId = String(r?.public_id || '');
        if (!r?.secure_url || !publicId) return false;
        return allowedPrefixes.some((prefix) => publicId.startsWith(`${prefix}/`) || publicId === prefix);
      })
      .map((r: any) => {
        const publicId = String(r.public_id);
        const parts = publicId.split('/');
        const folder = parts.length >= 2 ? parts[1] || 'about' : 'about';
        return {
          publicId,
          secureUrl: String(r.secure_url),
          format: String(r.format || 'jpg'),
          bytes: Number(r.bytes || 0),
          width: typeof r.width === 'number' ? r.width : undefined,
          height: typeof r.height === 'number' ? r.height : undefined,
          folder,
          createdAt: String(r.created_at || new Date().toISOString()),
        };
      })
      .sort((a: CloudinaryMediaItem, b: CloudinaryMediaItem) =>
        b.createdAt.localeCompare(a.createdAt)
      );
  } catch (err: any) {
    console.warn('[Cloudinary Media List Warning]', err?.message || err);
    return [];
  }
}

