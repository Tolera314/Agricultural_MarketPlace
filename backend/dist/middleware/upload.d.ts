import multer from 'multer';
import type { Request, Response, NextFunction } from 'express';
/**
 * Standard upload middleware for verification documents and images.
 * Limit: 5 MB per file.
 */
export declare const uploadMemoryDocument: multer.Multer;
/**
 * Image-only upload middleware (for avatars, product listings, delivery proofs).
 * Limit: 5 MB per file.
 */
export declare const uploadMemoryImage: multer.Multer;
/**
 * Helper middleware that intercepts Multer errors and passes standard FileUploadErrors.
 */
export declare function handleSingleUpload(fieldName?: string, uploader?: multer.Multer): (req: Request, res: Response, next: NextFunction) => void;
//# sourceMappingURL=upload.d.ts.map