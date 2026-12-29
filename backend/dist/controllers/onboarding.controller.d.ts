import type { Request, Response, NextFunction } from 'express';
/**
 * 1. GET /api/onboarding/status
 * Authoritative check of user's role, account status, onboarding progress, and profile verification.
 */
export declare function getOnboardingStatus(req: Request, res: Response, next: NextFunction): Promise<void | Response<any, Record<string, any>>>;
/**
 * 2. POST /api/onboarding/select-role
 * Server-authoritative role selection.
 * - Customer / Buyer: ensures buyer profile, immediately marks COMPLETED.
 * - Farmer / Delivery Worker: sets role, marks IN_PROGRESS to begin wizard.
 */
export declare function selectRole(req: Request, res: Response, next: NextFunction): Promise<void | Response<any, Record<string, any>>>;
/**
 * 3. POST /api/onboarding/draft
 * Persists onboarding draft state so user can resume anytime.
 */
export declare function saveDraft(req: Request, res: Response, next: NextFunction): Promise<void | Response<any, Record<string, any>>>;
/**
 * 4. GET /api/onboarding/draft
 * Retrieves saved draft.
 */
export declare function getDraft(req: Request, res: Response, next: NextFunction): Promise<void | Response<any, Record<string, any>>>;
/**
 * 5. POST /api/onboarding/upload
 * Secure document upload handler:
 * Streams directly from memory buffer into Cloudinary (zero local disk persistence).
 */
export declare function uploadDocument(req: Request, res: Response, next: NextFunction): Promise<void | Response<any, Record<string, any>>>;
export declare function buildCloudinaryDocumentCandidateUrls(params: {
    publicId: string;
    filename: string;
    isPdf: boolean;
    cloudName?: string | undefined;
}): string[];
/**
 * 6. GET /api/onboarding/documents/:filename
 * Secure document retrieval with authentication and ownership validation.
 * Streams authorized assets cleanly with authentic MIME headers (including PDFs).
 */
export declare function serveDocument(req: Request, res: Response, next: NextFunction): Promise<void | Response<any, Record<string, any>>>;
/**
 * 7. POST /api/onboarding/submit-farmer
 * Submits the Farmer Onboarding & Verification Application.
 */
export declare function submitFarmerApplication(req: Request, res: Response, next: NextFunction): Promise<void | Response<any, Record<string, any>>>;
/**
 * 8. POST /api/onboarding/submit-worker
 * Submits the Delivery Worker Onboarding & Verification Application.
 */
export declare function submitWorkerApplication(req: Request, res: Response, next: NextFunction): Promise<void | Response<any, Record<string, any>>>;
//# sourceMappingURL=onboarding.controller.d.ts.map