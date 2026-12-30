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
export declare const inMemoryAssetStore: Map<string, {
    buffer: Buffer;
    mime: string;
    bytes: number;
    createdAt: string;
}>;
/** In-memory media storage is strictly restricted to non-production test/offline runs. */
export declare function isMemoryMediaFallbackAllowed(): boolean;
/**
 * Inspects binary magic numbers (file header signatures) directly from the Buffer
 * to prevent MIME spoofing, disguised binaries, or corrupted uploads.
 */
export declare function detectMimeFromBuffer(buffer: Buffer): string | null;
/**
 * Validates file buffer size and authentic magic bytes.
 */
export declare function validateFileBuffer(buffer: Buffer, originalName: string, declaredMimeType: string, options?: ValidateFileOptions): string;
/**
 * Uploads a memory buffer directly to Cloudinary without writing to local disk.
 * Falls back safely to resilient in-memory asset caching if Cloudinary credentials
 * are not present in the current runtime environment (e.g. CI runners or local dev).
 */
export declare function uploadToCloudinary(buffer: Buffer, options: {
    folder: string;
    publicId?: string;
    resourceType?: 'image' | 'raw' | 'auto';
    tags?: string[];
}): Promise<UploadedAssetResult>;
/**
 * Safely deletes an asset from Cloudinary or in-memory cache by its publicId.
 */
export declare function resolveRealMediaUrl(url?: string | null): string | null;
export declare function extractCloudinaryPublicId(url: string | null | undefined): string | null;
export declare function deleteFromCloudinary(publicId: string, resourceType?: 'image' | 'raw' | 'video'): Promise<{
    success: boolean;
    result: string;
}>;
/**
 * Replaces an existing asset:
 * 1. Uploads the new asset to Cloudinary or memory first.
 * 2. If successful and oldPublicId was provided, safely deletes the old asset.
 */
export declare function replaceCloudinaryAsset(oldPublicId: string | null | undefined, newBuffer: Buffer, options: {
    folder: string;
    publicId?: string;
    resourceType?: 'image' | 'raw' | 'auto';
    tags?: string[];
}): Promise<UploadedAssetResult>;
/**
 * Generates a signed, time-limited private delivery URL for sensitive verification documents.
 */
export declare function generateSignedDeliveryUrl(publicId: string, options?: {
    format?: string;
    resourceType?: 'image' | 'raw';
    expiresInSeconds?: number;
}): string;
declare const PUBLIC_MEDIA_FOLDER_MAP: {
    readonly about: "agrimarket/about";
    readonly avatars: "agrimarket/avatars";
    readonly categories: "agrimarket/categories";
    readonly products: "agrimarket/products";
    readonly posts: "agrimarket/posts";
};
export type PublicMediaFolderKey = keyof typeof PUBLIC_MEDIA_FOLDER_MAP;
export declare function resolveSafePublicMediaFolder(folder?: string | null): string;
/**
 * Lists safe, non-sensitive public image assets stored in Cloudinary
 * (excluding private KYC verification documents and test scratch assets).
 */
export declare function listPublicCloudinaryMedia(options?: {
    folder?: string | undefined;
    maxResults?: number | undefined;
}): Promise<CloudinaryMediaItem[]>;
export {};
//# sourceMappingURL=cloudinary.service.d.ts.map