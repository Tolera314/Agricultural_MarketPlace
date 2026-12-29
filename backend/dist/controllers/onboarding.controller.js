import crypto from 'crypto';
import prisma from '../config/prisma.js';
import cloudinary, { isCloudinaryConfigured, resolveCloudinaryCredentials } from '../config/cloudinary.js';
import { uploadToCloudinary, validateFileBuffer, inMemoryAssetStore, isMemoryMediaFallbackAllowed, detectMimeFromBuffer, generateSignedDeliveryUrl, } from '../services/cloudinary.service.js';
const SAFE_DOCUMENT_FILENAME_REGEX = /^[A-Za-z0-9._-]+$/;
function matchesExactDocumentRef(candidate, filename) {
    if (typeof candidate !== 'string')
        return false;
    const trimmed = candidate.trim();
    if (!trimmed)
        return false;
    const withoutQuery = trimmed.split('?')[0] ?? '';
    const normalizedPath = withoutQuery.split('#')[0] ?? '';
    const lastSlashIdx = normalizedPath.lastIndexOf('/');
    const leaf = lastSlashIdx >= 0 ? normalizedPath.slice(lastSlashIdx + 1) : normalizedPath;
    return leaf === filename;
}
function jsonContainsExactDocumentRef(value, filename, depth = 0) {
    if (depth > 8 || value === null || value === undefined)
        return false;
    if (typeof value === 'string') {
        return matchesExactDocumentRef(value, filename);
    }
    if (Array.isArray(value)) {
        return value.some((item) => jsonContainsExactDocumentRef(item, filename, depth + 1));
    }
    if (typeof value === 'object') {
        return Object.values(value).some((entry) => jsonContainsExactDocumentRef(entry, filename, depth + 1));
    }
    return false;
}
import { VerificationStatus, AuditAction, VehicleType, Prisma } from '@prisma/client';
import { NotificationService } from '../services/notification.service.js';
import { serializeAuthUser, signAccessToken } from '../services/auth.service.js';
import { getAccessCookieOptions } from './auth.controller.js';
/**
 * 1. GET /api/onboarding/status
 * Authoritative check of user's role, account status, onboarding progress, and profile verification.
 */
export async function getOnboardingStatus(req, res, next) {
    try {
        const userId = req.auth?.sub;
        if (!userId) {
            return res.status(401).json({
                success: false,
                error: { field: 'auth', message: 'Please sign in to view your onboarding status.' },
            });
        }
        let user = null;
        try {
            user = await prisma.user.findUnique({
                where: { id: userId },
                include: {
                    buyerProfile: true,
                    farmerProfile: true,
                    deliveryProfile: true,
                },
            });
        }
        catch (dbErr) {
            console.warn('[Prisma getOnboardingStatus fallback]:', dbErr?.message);
        }
        if (!user) {
            return res.status(404).json({
                success: false,
                error: { field: 'user', message: 'User account could not be found. Please sign in again.' },
            });
        }
        return res.json({
            success: true,
            data: {
                userId: user.id,
                fullName: user.fullName,
                phone: user.phone,
                email: user.email,
                role: user.role,
                isVerified: user.isVerified,
                isActive: user.isActive,
                onboardingStatus: user.onboardingStatus || 'COMPLETED',
                onboardingDraft: user.onboardingDraft || null,
                farmerProfile: user.farmerProfile
                    ? {
                        id: user.farmerProfile.id,
                        farmName: user.farmerProfile.farmName,
                        farmDescription: user.farmerProfile.farmDescription,
                        verificationStatus: user.farmerProfile.verificationStatus,
                        verificationNote: user.farmerProfile.verificationNote,
                        verificationDocuments: user.farmerProfile.verificationDocuments || null,
                        farmLatitude: user.farmerProfile.farmLatitude,
                        farmLongitude: user.farmerProfile.farmLongitude,
                        createdAt: user.farmerProfile.createdAt,
                        updatedAt: user.farmerProfile.updatedAt,
                    }
                    : null,
                deliveryProfile: user.deliveryProfile
                    ? {
                        id: user.deliveryProfile.id,
                        vehicleType: user.deliveryProfile.vehicleType,
                        vehiclePlate: user.deliveryProfile.vehiclePlate,
                        vehicleCapacityKg: user.deliveryProfile.vehicleCapacityKg,
                        usableCargoVolumeM3: user.deliveryProfile.usableCargoVolumeM3,
                        hasRefrigeration: user.deliveryProfile.hasRefrigeration,
                        operatingCities: user.deliveryProfile.operatingCities,
                        availability: user.deliveryProfile.availability,
                        verificationStatus: user.deliveryProfile.verificationStatus,
                        verificationNote: user.deliveryProfile.verificationNote || null,
                        verificationDocuments: user.deliveryProfile.verificationDocuments || null,
                        activeJobCount: user.deliveryProfile.activeJobCount,
                        createdAt: user.deliveryProfile.createdAt,
                        updatedAt: user.deliveryProfile.updatedAt,
                    }
                    : null,
                buyerProfile: user.buyerProfile
                    ? {
                        id: user.buyerProfile.id,
                        preferredDeliveryAddress: user.buyerProfile.preferredDeliveryAddress,
                    }
                    : null,
            },
        });
    }
    catch (err) {
        return next(err);
    }
}
/**
 * 2. POST /api/onboarding/select-role
 * Server-authoritative role selection.
 * - Customer / Buyer: ensures buyer profile, immediately marks COMPLETED.
 * - Farmer / Delivery Worker: sets role, marks IN_PROGRESS to begin wizard.
 */
export async function selectRole(req, res, next) {
    try {
        const userId = req.auth?.sub;
        if (!userId) {
            return res.status(401).json({
                success: false,
                error: { field: 'auth', message: 'Authentication required. Please sign in to choose an account role.' },
            });
        }
        const { role } = req.body;
        const allowedRoles = ['BUYER', 'FARMER', 'DELIVERY_WORKER'];
        if (!role || !allowedRoles.includes(role)) {
            return res.status(400).json({
                success: false,
                error: {
                    field: 'role',
                    message: 'Please choose a valid account role: Buyer, Farmer, or Delivery Worker.',
                },
            });
        }
        const user = await prisma.user.findUnique({ where: { id: userId } });
        if (!user) {
            return res.status(404).json({
                success: false,
                error: { field: 'user', message: 'User account could not be found. Please sign in again.' },
            });
        }
        // Privileged roles can never be changed through self-service onboarding;
        // role changes for ADMIN/SUPERADMIN require the authorized superadmin workflow.
        if (user.role === 'ADMIN' || user.role === 'SUPERADMIN') {
            return res.status(403).json({
                success: false,
                error: {
                    field: 'role',
                    message: 'Administrator accounts cannot change roles through self-service onboarding.',
                },
            });
        }
        // Protection: Prevent arbitrary role switching if already verified (except Buyer -> any)
        if (user.onboardingStatus === 'COMPLETED' &&
            user.role !== 'BUYER' &&
            user.role !== role) {
            return res.status(403).json({
                success: false,
                error: {
                    field: 'role',
                    message: 'Your account is already verified and active. Changing your primary role requires administrator authorization.',
                },
            });
        }
        let updatedUser;
        let nextOnboardingStatus;
        if (role === 'BUYER') {
            nextOnboardingStatus = 'COMPLETED';
            updatedUser = await prisma.$transaction(async (tx) => {
                const u = await tx.user.update({
                    where: { id: userId },
                    data: {
                        role: 'BUYER',
                        onboardingStatus: 'COMPLETED',
                    },
                    include: {
                        userProfile: { select: { avatarUrl: true, preferredLanguage: true, orderSmsUpdates: true } },
                    },
                });
                // Ensure BuyerProfile exists idempotently
                await tx.buyerProfile.upsert({
                    where: { userId },
                    create: { userId },
                    update: {},
                });
                return u;
            });
        }
        else {
            nextOnboardingStatus = 'IN_PROGRESS';
            updatedUser = await prisma.user.update({
                where: { id: userId },
                data: {
                    role: role,
                    onboardingStatus: 'IN_PROGRESS',
                },
                include: {
                    userProfile: { select: { avatarUrl: true, preferredLanguage: true, orderSmsUpdates: true } },
                },
            });
        }
        // Issue a short-lived revocable access JWT with the updated role & tokenVersion, and sync HttpOnly cookie
        const token = signAccessToken({
            id: updatedUser.id,
            role: updatedUser.role,
            tokenVersion: updatedUser.tokenVersion,
        });
        res.cookie('accessToken', token, getAccessCookieOptions(undefined, req));
        return res.json({
            success: true,
            message: `Role assigned successfully as ${role}.`,
            data: {
                accessToken: token,
                token,
                user: serializeAuthUser({
                    ...updatedUser,
                    onboardingStatus: nextOnboardingStatus,
                }),
            },
        });
    }
    catch (err) {
        return next(err);
    }
}
/**
 * 3. POST /api/onboarding/draft
 * Persists onboarding draft state so user can resume anytime.
 */
export async function saveDraft(req, res, next) {
    try {
        const userId = req.auth?.sub;
        if (!userId) {
            return res.status(401).json({
                success: false,
                error: { field: 'auth', message: 'Authentication required. Please sign in to save your draft.' },
            });
        }
        const { draft } = req.body;
        if (!draft || typeof draft !== 'object') {
            return res.status(400).json({
                success: false,
                error: { field: 'draft', message: 'Draft information is required to save your progress.' },
            });
        }
        const updatedUser = await prisma.user.update({
            where: { id: userId },
            data: { onboardingDraft: draft },
        });
        // Send SMS for Draft Resumption (Ethio Telecom / Geez SMS)
        if (updatedUser.phone) {
            NotificationService.sendDraftResumptionSMS({
                phone: updatedUser.phone,
                fullName: updatedUser.fullName,
                role: updatedUser.role,
            }).catch((e) => console.warn('[Draft Resumption SMS Failed]', e));
        }
        return res.json({
            success: true,
            message: 'Draft saved successfully. A resumption link has been sent to your phone via SMS.',
            data: { savedAt: new Date().toISOString() },
        });
    }
    catch (err) {
        return next(err);
    }
}
/**
 * 4. GET /api/onboarding/draft
 * Retrieves saved draft.
 */
export async function getDraft(req, res, next) {
    try {
        const userId = req.auth?.sub;
        if (!userId) {
            return res.status(401).json({
                success: false,
                error: { field: 'auth', message: 'Authentication required. Please sign in to resume your draft.' },
            });
        }
        const user = await prisma.user.findUnique({
            where: { id: userId },
            select: { onboardingDraft: true },
        });
        return res.json({
            success: true,
            data: { draft: user?.onboardingDraft || null },
        });
    }
    catch (err) {
        return next(err);
    }
}
/**
 * 5. POST /api/onboarding/upload
 * Secure document upload handler:
 * Streams directly from memory buffer into Cloudinary (zero local disk persistence).
 */
export async function uploadDocument(req, res, next) {
    try {
        const userId = req.auth?.sub;
        if (!userId) {
            return res.status(401).json({
                success: false,
                error: { field: 'auth', message: 'Authentication required. Please sign in to upload verification files.' },
            });
        }
        if (!req.file || !req.file.buffer) {
            return res.status(400).json({
                success: false,
                error: { field: 'file', message: 'Please select a photo or document file to upload.' },
            });
        }
        const detectedMime = validateFileBuffer(req.file.buffer, req.file.originalname, req.file.mimetype, {
            allowedMimes: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'],
            maxSizeBytes: 5 * 1024 * 1024,
            fieldName: 'file',
        });
        const isPdf = detectedMime === 'application/pdf';
        const extension = isPdf ? 'pdf' : (detectedMime.split('/')[1] || 'jpg');
        const safeBaseId = `${Date.now()}-${crypto.randomUUID()}`;
        const filename = `${safeBaseId}.${extension}`;
        // Upload memory buffer directly to Cloudinary
        const uploaded = await uploadToCloudinary(req.file.buffer, {
            folder: 'agrimarket/documents',
            publicId: safeBaseId,
            resourceType: isPdf ? 'raw' : 'image',
            tags: ['verification_doc', `user_${userId}`],
        });
        const documentUrl = `/api/onboarding/documents/${filename}`;
        await prisma.onboardingDocument.create({
            data: {
                userId,
                filename,
                publicId: uploaded.publicId,
                mimeType: detectedMime,
                bytes: uploaded.bytes,
                purpose: typeof req.body?.purpose === 'string' ? req.body.purpose.trim().slice(0, 64) || null : null,
            },
        });
        return res.status(201).json({
            success: true,
            message: 'Document uploaded successfully.',
            data: {
                documentUrl,
                secureUrl: uploaded.secureUrl,
                publicId: uploaded.publicId,
                filename,
                originalName: req.file.originalname,
                mimeType: detectedMime,
                sizeBytes: uploaded.bytes,
            },
        });
    }
    catch (err) {
        return next(err);
    }
}
export function buildCloudinaryDocumentCandidateUrls(params) {
    const { publicId, filename, isPdf, cloudName } = params;
    const configured = isCloudinaryConfigured();
    const sdkCloudName = cloudinary.config().cloud_name;
    const resolvedCloudName = cloudName?.trim() ||
        resolveCloudinaryCredentials().cloudName ||
        (typeof sdkCloudName === 'string' && sdkCloudName.trim() ? sdkCloudName.trim() : undefined);
    if (!resolvedCloudName) {
        return [];
    }
    const extMatch = filename.toLowerCase().match(/\.([a-z0-9]+)$/);
    const ext = extMatch?.[1] || (isPdf ? 'pdf' : 'jpg');
    if (isPdf) {
        return Array.from(new Set([
            // Primary uploadToCloudinary(..., { resourceType: 'raw', publicId }) format (extensionless public_id)
            cloudinary.url(publicId, { secure: true, cloud_name: resolvedCloudName, resource_type: 'raw' }),
            // Explicit .pdf raw asset fallback
            cloudinary.url(publicId, { secure: true, cloud_name: resolvedCloudName, resource_type: 'raw', format: 'pdf' }),
            // Legacy image-typed PDF asset fallback
            cloudinary.url(publicId, { secure: true, cloud_name: resolvedCloudName, resource_type: 'image', format: 'pdf' }),
            // Signed download URL fallbacks (succeeds even when unauthenticated PDF delivery is restricted)
            ...(configured
                ? [
                    generateSignedDeliveryUrl(publicId, { format: 'pdf', resourceType: 'raw' }),
                    generateSignedDeliveryUrl(publicId, { format: 'pdf', resourceType: 'image' }),
                ]
                : []),
        ].filter(Boolean)));
    }
    return Array.from(new Set([
        cloudinary.url(publicId, { secure: true, cloud_name: resolvedCloudName, resource_type: 'image' }),
        cloudinary.url(publicId, { secure: true, cloud_name: resolvedCloudName, resource_type: 'image', format: ext }),
        ...(configured ? [generateSignedDeliveryUrl(publicId, { format: ext, resourceType: 'image' })] : []),
    ].filter(Boolean)));
}
/**
 * 6. GET /api/onboarding/documents/:filename
 * Secure document retrieval with authentication and ownership validation.
 * Streams authorized assets cleanly with authentic MIME headers (including PDFs).
 */
export async function serveDocument(req, res, next) {
    try {
        const userId = req.auth?.sub;
        const userRole = req.auth?.role;
        if (!userId) {
            return res.status(401).json({
                success: false,
                error: { field: 'auth', message: 'Authentication required to access documents.' },
            });
        }
        const rawFilename = req.params.filename;
        const filename = Array.isArray(rawFilename) ? rawFilename[0] : rawFilename;
        if (!filename ||
            typeof filename !== 'string' ||
            !SAFE_DOCUMENT_FILENAME_REGEX.test(filename) ||
            filename.includes('..')) {
            return res.status(400).json({
                success: false,
                error: { field: 'filename', message: 'Invalid document filename requested.' },
            });
        }
        const docRecord = await prisma.onboardingDocument.findUnique({
            where: { filename },
            select: { userId: true, publicId: true, mimeType: true },
        });
        // Role-based authorization: Admins can inspect all verification documents; regular users can only inspect their own
        const isAdmin = userRole === 'ADMIN' || userRole === 'SUPERADMIN';
        if (!isAdmin) {
            if (docRecord) {
                if (docRecord.userId !== userId) {
                    return res.status(403).json({
                        success: false,
                        error: { message: 'You do not have permission to view this verification document.' },
                    });
                }
            }
            else {
                // Legacy fallback for documents uploaded before onboarding_documents registry: exact leaf equality only
                const ownerRecord = await prisma.user.findUnique({
                    where: { id: userId },
                    select: {
                        onboardingDraft: true,
                        farmerProfile: { select: { verificationDocuments: true } },
                        deliveryProfile: { select: { verificationDocuments: true } },
                    },
                });
                const hasExactRef = jsonContainsExactDocumentRef(ownerRecord?.farmerProfile?.verificationDocuments, filename) ||
                    jsonContainsExactDocumentRef(ownerRecord?.deliveryProfile?.verificationDocuments, filename) ||
                    jsonContainsExactDocumentRef(ownerRecord?.onboardingDraft, filename);
                if (!hasExactRef) {
                    return res.status(403).json({
                        success: false,
                        error: { message: 'You do not have permission to view this verification document.' },
                    });
                }
            }
        }
        const filenameWithoutExt = filename.replace(/\.[^/.]+$/, '');
        const defaultPublicId = `agrimarket/documents/${filenameWithoutExt}`;
        const publicId = docRecord?.publicId || defaultPublicId;
        const isPdf = docRecord?.mimeType === 'application/pdf' || filename.toLowerCase().endsWith('.pdf');
        const safeDispositionName = filename.replace(/"/g, '');
        // Record privileged cross-user document access for accountability.
        // Never log document contents or identity numbers.
        if (isAdmin) {
            try {
                const forwarded = req.headers['x-forwarded-for'];
                const ipAddress = (typeof forwarded === 'string'
                    ? (forwarded.split(',')[0] || '').trim()
                    : req.socket.remoteAddress) || null;
                const userAgent = req.headers['user-agent'] || null;
                await prisma.auditLog.create({
                    data: {
                        actorId: userId,
                        action: AuditAction.VIEW,
                        entityType: 'VerificationDocument',
                        entityId: publicId,
                        newValue: { accessedByRole: userRole, filename },
                        ipAddress,
                        userAgent,
                    },
                });
            }
            catch (auditErr) {
                console.warn('[Document Access Audit] Failed to record privileged document view:', auditErr);
            }
        }
        // Serve in-memory fallback assets only when explicitly allowed.
        const memoryAsset = isMemoryMediaFallbackAllowed()
            ? inMemoryAssetStore.get(publicId) || inMemoryAssetStore.get(defaultPublicId)
            : undefined;
        if (memoryAsset) {
            const detected = detectMimeFromBuffer(memoryAsset.buffer);
            const mime = detected || memoryAsset.mime || (isPdf ? 'application/pdf' : 'application/octet-stream');
            res.setHeader('Content-Type', mime);
            res.setHeader('Content-Length', memoryAsset.bytes);
            res.setHeader('Cache-Control', 'private, no-store');
            res.setHeader('X-Content-Type-Options', 'nosniff');
            res.setHeader('Cross-Origin-Resource-Policy', 'same-site');
            res.setHeader('Content-Disposition', `inline; filename="${safeDispositionName}"`);
            return res.end(memoryAsset.buffer);
        }
        // 2. If Cloudinary is configured, stream the asset through this
        // authenticated endpoint so the permanent public CDN URL is never exposed
        // to the client (browser history, referer headers, or link sharing).
        if (isCloudinaryConfigured()) {
            const candidateUrls = buildCloudinaryDocumentCandidateUrls({
                publicId,
                filename,
                isPdf,
            });
            let fetchedBuffer = null;
            let upstreamHeaderMime = null;
            let hadNetworkError = false;
            for (const remoteUrl of candidateUrls) {
                try {
                    const upstream = await fetch(remoteUrl);
                    if (upstream.ok && upstream.body) {
                        const buf = Buffer.from(await upstream.arrayBuffer());
                        if (buf.length > 0) {
                            fetchedBuffer = buf;
                            upstreamHeaderMime = upstream.headers.get('content-type')?.split(';')[0]?.trim() || null;
                            break;
                        }
                    }
                }
                catch (proxyErr) {
                    hadNetworkError = true;
                    console.warn('[Document Proxy] Candidate fetch failed:', proxyErr);
                }
            }
            if (fetchedBuffer) {
                const sniffedMime = detectMimeFromBuffer(fetchedBuffer);
                const usableUpstreamMime = upstreamHeaderMime && upstreamHeaderMime.toLowerCase() !== 'application/octet-stream'
                    ? upstreamHeaderMime
                    : null;
                const contentType = sniffedMime ||
                    docRecord?.mimeType ||
                    (isPdf ? 'application/pdf' : usableUpstreamMime) ||
                    'application/octet-stream';
                res.setHeader('Content-Type', contentType);
                res.setHeader('Content-Length', fetchedBuffer.length);
                res.setHeader('Cache-Control', 'private, no-store');
                res.setHeader('X-Content-Type-Options', 'nosniff');
                res.setHeader('Cross-Origin-Resource-Policy', 'same-site');
                res.setHeader('Content-Disposition', `inline; filename="${safeDispositionName}"`);
                return res.end(fetchedBuffer);
            }
            if (hadNetworkError) {
                return res.status(502).json({
                    success: false,
                    error: { field: 'filename', message: 'Document storage is temporarily unavailable. Please try again.' },
                });
            }
        }
        return res.status(404).json({
            success: false,
            error: { field: 'filename', message: 'The requested document could not be found.' },
        });
    }
    catch (err) {
        return next(err);
    }
}
/**
 * 7. POST /api/onboarding/submit-farmer
 * Submits the Farmer Onboarding & Verification Application.
 */
export async function submitFarmerApplication(req, res, next) {
    try {
        const userId = req.auth?.sub;
        if (!userId) {
            return res.status(401).json({
                success: false,
                error: { field: 'auth', message: 'Authentication required. Please sign in to submit your application.' },
            });
        }
        const { farmName, farmDescription, region, woreda, kebele, farmLatitude, farmLongitude, farmSizeHectares, isOrganic, categories, expectedProducts, marketId, identityType, identityNumber, identityDocUrl, faydaNumber, faydaDocUrl, landCertificateUrl, consentedToTerms, } = req.body;
        // Clear validation checks with helpful user messages
        if (!farmName || typeof farmName !== 'string' || farmName.trim().length < 2) {
            return res.status(400).json({
                success: false,
                error: { field: 'farmName', message: 'Please enter your farm or enterprise name (at least 2 characters).' },
            });
        }
        if (!identityType || !identityNumber || typeof identityNumber !== 'string' || !identityNumber.trim()) {
            return res.status(400).json({
                success: false,
                error: {
                    field: 'identityNumber',
                    message: 'Please choose an identification type (Kebele ID, Fayda National ID, or Passport) and enter your ID number.',
                },
            });
        }
        if (!consentedToTerms) {
            return res.status(400).json({
                success: false,
                error: {
                    field: 'consent',
                    message: 'You must confirm the accuracy of your farm details and agree to the marketplace seller terms.',
                },
            });
        }
        // Privileged accounts must never be demoted through self-service applications.
        const applicant = await prisma.user.findUnique({
            where: { id: userId },
            select: { role: true },
        });
        if (applicant?.role === 'ADMIN' || applicant?.role === 'SUPERADMIN') {
            return res.status(403).json({
                success: false,
                error: {
                    field: 'role',
                    message: 'Administrator accounts cannot submit role applications through self-service onboarding.',
                },
            });
        }
        // A verified farmer must not silently lose VERIFIED status by resubmitting;
        // profile/verification changes require the authorized admin review process.
        const existingFarmerProfile = await prisma.farmerProfile.findUnique({
            where: { userId },
            select: { verificationStatus: true },
        });
        if (existingFarmerProfile?.verificationStatus === VerificationStatus.VERIFIED) {
            return res.status(409).json({
                success: false,
                error: {
                    field: 'verification',
                    message: 'Your farmer account is already verified. To update verification details, please contact AgriMarket support.',
                },
            });
        }
        const lat = typeof farmLatitude === 'number' && !isNaN(farmLatitude) ? farmLatitude : 9.0222;
        const lon = typeof farmLongitude === 'number' && !isNaN(farmLongitude) ? farmLongitude : 38.7468;
        const parsedSize = typeof farmSizeHectares === 'number' ? farmSizeHectares : parseFloat(String(farmSizeHectares || '1.0'));
        const sizeHectares = isNaN(parsedSize) || parsedSize <= 0 ? 1.0 : parsedSize;
        // Safe foreign key lookup for marketId (prevents foreign key constraint crash)
        let validMarketId = null;
        if (marketId && typeof marketId === 'string' && marketId.trim() !== '') {
            try {
                const foundMarket = await prisma.market.findFirst({
                    where: {
                        OR: [
                            { id: marketId.trim() },
                            { name: { contains: marketId.trim(), mode: 'insensitive' } },
                        ],
                    },
                    select: { id: true },
                });
                if (foundMarket) {
                    validMarketId = foundMarket.id;
                }
            }
            catch {
                validMarketId = null;
            }
        }
        const verificationDocs = {
            identityType,
            identityNumber: identityNumber.trim(),
            identityDocUrl: identityDocUrl || null,
            faydaNumber: faydaNumber ? faydaNumber.trim() : null,
            faydaDocUrl: faydaDocUrl || null,
            landCertificateUrl: landCertificateUrl || null,
            region: region || 'Oromia',
            woreda: woreda || 'Local Woreda',
            kebele: kebele || 'Local Kebele',
            categories: categories || ['vegetables'],
            expectedProducts: expectedProducts || 'Fresh agricultural produce',
            preferredMarket: marketId || null,
            submittedAt: new Date().toISOString(),
        };
        // Atomic transaction
        const result = await prisma.$transaction(async (tx) => {
            // 1. Ensure user has role FARMER and status PENDING_VERIFICATION
            const user = await tx.user.update({
                where: { id: userId },
                data: {
                    role: 'FARMER',
                    onboardingStatus: 'PENDING_VERIFICATION',
                    onboardingDraft: Prisma.DbNull, // Clear completed draft
                },
                include: {
                    userProfile: { select: { avatarUrl: true, preferredLanguage: true, orderSmsUpdates: true } },
                },
            });
            // 2. Upsert FarmerProfile with foreign key resilience
            let profile;
            try {
                profile = await tx.farmerProfile.upsert({
                    where: { userId },
                    create: {
                        userId,
                        farmName: farmName.trim(),
                        farmDescription: farmDescription ? farmDescription.trim() : null,
                        farmSizeHectares: sizeHectares,
                        isOrganic: Boolean(isOrganic),
                        certifications: isOrganic ? ['Organic Certified'] : [],
                        verificationStatus: VerificationStatus.PENDING,
                        verificationNote: 'Pending administrator document verification.',
                        verificationDocuments: verificationDocs,
                        farmLatitude: lat,
                        farmLongitude: lon,
                        marketId: validMarketId,
                    },
                    update: {
                        farmName: farmName.trim(),
                        farmDescription: farmDescription ? farmDescription.trim() : null,
                        farmSizeHectares: sizeHectares,
                        isOrganic: Boolean(isOrganic),
                        verificationStatus: VerificationStatus.PENDING,
                        verificationNote: 'Resubmitted — pending administrator review.',
                        verificationDocuments: verificationDocs,
                        farmLatitude: lat,
                        farmLongitude: lon,
                        marketId: validMarketId,
                    },
                });
            }
            catch (upsertErr) {
                if (upsertErr?.code === 'P2003') {
                    // Fallback if marketId foreign key violates constraint
                    profile = await tx.farmerProfile.upsert({
                        where: { userId },
                        create: {
                            userId,
                            farmName: farmName.trim(),
                            farmDescription: farmDescription ? farmDescription.trim() : null,
                            farmSizeHectares: sizeHectares,
                            isOrganic: Boolean(isOrganic),
                            certifications: isOrganic ? ['Organic Certified'] : [],
                            verificationStatus: VerificationStatus.PENDING,
                            verificationNote: 'Pending administrator document verification.',
                            verificationDocuments: verificationDocs,
                            farmLatitude: lat,
                            farmLongitude: lon,
                            marketId: null,
                        },
                        update: {
                            farmName: farmName.trim(),
                            farmDescription: farmDescription ? farmDescription.trim() : null,
                            farmSizeHectares: sizeHectares,
                            isOrganic: Boolean(isOrganic),
                            verificationStatus: VerificationStatus.PENDING,
                            verificationNote: 'Resubmitted — pending administrator review.',
                            verificationDocuments: verificationDocs,
                            farmLatitude: lat,
                            farmLongitude: lon,
                            marketId: null,
                        },
                    });
                }
                else {
                    throw upsertErr;
                }
            }
            // 3. Audit Log
            await tx.auditLog.create({
                data: {
                    actorId: userId,
                    action: AuditAction.CREATE,
                    entityType: 'FarmerProfile',
                    entityId: profile.id,
                    newValue: {
                        farmName: profile.farmName,
                        verificationStatus: 'PENDING',
                        submittedAt: verificationDocs.submittedAt,
                    },
                },
            });
            return { user, profile };
        });
        // Issue a short-lived revocable access JWT with updated FARMER role & tokenVersion, and sync cookie
        const token = signAccessToken({
            id: result.user.id,
            role: result.user.role,
            tokenVersion: result.user.tokenVersion,
        });
        res.cookie('accessToken', token, getAccessCookieOptions(undefined, req));
        return res.status(200).json({
            success: true,
            message: 'Farmer verification application submitted successfully. Administrator review is pending.',
            data: {
                accessToken: token,
                token,
                profileId: result.profile.id,
                verificationStatus: result.profile.verificationStatus,
                submittedAt: verificationDocs.submittedAt,
                user: serializeAuthUser(result.user),
            },
        });
    }
    catch (err) {
        return next(err);
    }
}
/**
 * 8. POST /api/onboarding/submit-worker
 * Submits the Delivery Worker Onboarding & Verification Application.
 */
export async function submitWorkerApplication(req, res, next) {
    try {
        const userId = req.auth?.sub;
        if (!userId) {
            return res.status(401).json({
                success: false,
                error: { field: 'auth', message: 'Authentication required. Please sign in to submit your application.' },
            });
        }
        const { vehicleType, vehiclePlate, vehicleCapacityKg, usableCargoVolumeM3, hasRefrigeration, operatingCity, operatingCities, deliveryZoneId, identityType, identityNumber, identityDocUrl, faydaNumber, faydaDocUrl, driverLicenseNumber, driverLicenseDocUrl, locationConsent, consentedToTerms, } = req.body;
        // Validate transport method
        const validVehicleTypes = [
            'BICYCLE',
            'MOTORCYCLE',
            'THREE_WHEELER',
            'PICKUP_TRUCK',
            'TRUCK',
            'OTHER',
        ];
        if (!vehicleType || !validVehicleTypes.includes(vehicleType)) {
            return res.status(400).json({
                success: false,
                error: {
                    field: 'vehicleType',
                    message: 'Please choose a valid delivery transport method (Bicycle, Motorcycle, Three-Wheeler, Pickup Truck, or Truck).',
                },
            });
        }
        // Conditional rule: motorized vehicles require plate and driver license
        const isMotorized = ['MOTORCYCLE', 'THREE_WHEELER', 'PICKUP_TRUCK', 'TRUCK'].includes(vehicleType);
        if (isMotorized) {
            if (!vehiclePlate || typeof vehiclePlate !== 'string' || vehiclePlate.trim().length < 3) {
                return res.status(400).json({
                    success: false,
                    error: { field: 'vehiclePlate', message: 'Vehicle license plate number is required for motorized transport (e.g., 3-12345 AA).' },
                });
            }
            if (!driverLicenseNumber || typeof driverLicenseNumber !== 'string' || !driverLicenseNumber.trim()) {
                return res.status(400).json({
                    success: false,
                    error: { field: 'driverLicenseNumber', message: 'A valid driver license number is required for motorized delivery vehicles.' },
                });
            }
        }
        if (!identityType || !identityNumber || typeof identityNumber !== 'string' || !identityNumber.trim()) {
            return res.status(400).json({
                success: false,
                error: { field: 'identityNumber', message: 'Please select an identification type and enter your ID number.' },
            });
        }
        if (!locationConsent) {
            return res.status(400).json({
                success: false,
                error: {
                    field: 'locationConsent',
                    message: 'Duty location consent is required so the system can match you with nearby delivery pickup orders.',
                },
            });
        }
        if (!consentedToTerms) {
            return res.status(400).json({
                success: false,
                error: { field: 'consent', message: 'Please confirm that your courier details are accurate and agree to the delivery partner terms.' },
            });
        }
        // Privileged accounts must never be demoted through self-service applications.
        const applicant = await prisma.user.findUnique({
            where: { id: userId },
            select: { role: true },
        });
        if (applicant?.role === 'ADMIN' || applicant?.role === 'SUPERADMIN') {
            return res.status(403).json({
                success: false,
                error: {
                    field: 'role',
                    message: 'Administrator accounts cannot submit role applications through self-service onboarding.',
                },
            });
        }
        // A verified worker must not silently lose VERIFIED status by resubmitting;
        // verification changes require the authorized admin review process.
        const existingWorkerProfile = await prisma.deliveryWorkerProfile.findUnique({
            where: { userId },
            select: { verificationStatus: true },
        });
        if (existingWorkerProfile?.verificationStatus === VerificationStatus.VERIFIED) {
            return res.status(409).json({
                success: false,
                error: {
                    field: 'verification',
                    message: 'Your delivery worker account is already verified. To update verification details, please contact AgriMarket support.',
                },
            });
        }
        const parsedCap = typeof vehicleCapacityKg === 'number' ? vehicleCapacityKg : parseFloat(String(vehicleCapacityKg || ''));
        const capacityKg = isNaN(parsedCap) || parsedCap <= 0 ? (isMotorized ? 150 : 25) : parsedCap;
        const isTruckIntercity = ['PICKUP_TRUCK', 'TRUCK'].includes(vehicleType);
        const parsedVolume = typeof usableCargoVolumeM3 === 'number'
            ? usableCargoVolumeM3
            : parseFloat(String(usableCargoVolumeM3 || ''));
        const volumeM3 = !isNaN(parsedVolume) && parsedVolume > 0
            ? parsedVolume
            : isTruckIntercity
                ? Math.max(1, Number((capacityKg / 180).toFixed(2)))
                : null;
        const coldChainReady = isTruckIntercity ? Boolean(hasRefrigeration) : false;
        const normalizedOperatingCities = Array.isArray(operatingCities)
            ? operatingCities.filter((c) => typeof c === 'string' && c.trim()).map((c) => c.trim())
            : typeof operatingCity === 'string' && operatingCity.trim()
                ? [operatingCity.trim()]
                : ['Addis Ababa'];
        // Safe foreign key lookup for deliveryZoneId (prevents foreign key constraint crash)
        let validDeliveryZoneId = null;
        if (deliveryZoneId && typeof deliveryZoneId === 'string' && deliveryZoneId.trim() !== '') {
            try {
                const foundZone = await prisma.deliveryZone.findFirst({
                    where: {
                        OR: [
                            { id: deliveryZoneId.trim() },
                            { name: { contains: deliveryZoneId.trim(), mode: 'insensitive' } },
                        ],
                    },
                    select: { id: true },
                });
                if (foundZone) {
                    validDeliveryZoneId = foundZone.id;
                }
            }
            catch {
                validDeliveryZoneId = null;
            }
        }
        const verificationDocs = {
            identityType,
            identityNumber: identityNumber.trim(),
            identityDocUrl: identityDocUrl || null,
            faydaNumber: faydaNumber ? faydaNumber.trim() : null,
            faydaDocUrl: faydaDocUrl || null,
            driverLicenseNumber: driverLicenseNumber ? driverLicenseNumber.trim() : null,
            driverLicenseDocUrl: driverLicenseDocUrl || null,
            operatingCity: operatingCity || 'Addis Ababa',
            preferredZone: deliveryZoneId || null,
            submittedAt: new Date().toISOString(),
        };
        // Atomic transaction
        const result = await prisma.$transaction(async (tx) => {
            // 1. Ensure user has role DELIVERY_WORKER and status PENDING_VERIFICATION
            const user = await tx.user.update({
                where: { id: userId },
                data: {
                    role: 'DELIVERY_WORKER',
                    onboardingStatus: 'PENDING_VERIFICATION',
                    onboardingDraft: Prisma.DbNull,
                },
                include: {
                    userProfile: { select: { avatarUrl: true, preferredLanguage: true, orderSmsUpdates: true } },
                },
            });
            // 2. Upsert DeliveryWorkerProfile with foreign key resilience
            let profile;
            try {
                profile = await tx.deliveryWorkerProfile.upsert({
                    where: { userId },
                    create: {
                        userId,
                        vehicleType: vehicleType,
                        vehiclePlate: vehiclePlate ? vehiclePlate.trim().toUpperCase() : null,
                        vehicleCapacityKg: capacityKg,
                        usableCargoVolumeM3: volumeM3,
                        hasRefrigeration: coldChainReady,
                        operatingCities: normalizedOperatingCities,
                        verificationStatus: VerificationStatus.PENDING,
                        verificationNote: 'Pending administrator fleet compliance review.',
                        verificationDocuments: verificationDocs,
                        deliveryZoneId: validDeliveryZoneId,
                        locationConsentGranted: Boolean(locationConsent),
                        locationConsentAt: locationConsent ? new Date() : null,
                    },
                    update: {
                        vehicleType: vehicleType,
                        vehiclePlate: vehiclePlate ? vehiclePlate.trim().toUpperCase() : null,
                        vehicleCapacityKg: capacityKg,
                        usableCargoVolumeM3: volumeM3,
                        hasRefrigeration: coldChainReady,
                        operatingCities: normalizedOperatingCities,
                        verificationStatus: VerificationStatus.PENDING,
                        verificationNote: 'Resubmitted — pending administrator fleet compliance review.',
                        verificationDocuments: verificationDocs,
                        deliveryZoneId: validDeliveryZoneId,
                        locationConsentGranted: Boolean(locationConsent),
                        locationConsentAt: locationConsent ? new Date() : null,
                    },
                });
            }
            catch (upsertErr) {
                if (upsertErr?.code === 'P2003') {
                    // Fallback if deliveryZoneId violates foreign key constraint
                    profile = await tx.deliveryWorkerProfile.upsert({
                        where: { userId },
                        create: {
                            userId,
                            vehicleType: vehicleType,
                            vehiclePlate: vehiclePlate ? vehiclePlate.trim().toUpperCase() : null,
                            vehicleCapacityKg: capacityKg,
                            usableCargoVolumeM3: volumeM3,
                            hasRefrigeration: coldChainReady,
                            operatingCities: normalizedOperatingCities,
                            verificationStatus: VerificationStatus.PENDING,
                            verificationNote: 'Pending administrator fleet compliance review.',
                            verificationDocuments: verificationDocs,
                            deliveryZoneId: null,
                            locationConsentGranted: Boolean(locationConsent),
                            locationConsentAt: locationConsent ? new Date() : null,
                        },
                        update: {
                            vehicleType: vehicleType,
                            vehiclePlate: vehiclePlate ? vehiclePlate.trim().toUpperCase() : null,
                            vehicleCapacityKg: capacityKg,
                            usableCargoVolumeM3: volumeM3,
                            hasRefrigeration: coldChainReady,
                            operatingCities: normalizedOperatingCities,
                            verificationStatus: VerificationStatus.PENDING,
                            verificationNote: 'Resubmitted — pending administrator fleet compliance review.',
                            verificationDocuments: verificationDocs,
                            deliveryZoneId: null,
                            locationConsentGranted: Boolean(locationConsent),
                            locationConsentAt: locationConsent ? new Date() : null,
                        },
                    });
                }
                else {
                    throw upsertErr;
                }
            }
            // 3. Audit Log
            await tx.auditLog.create({
                data: {
                    actorId: userId,
                    action: AuditAction.CREATE,
                    entityType: 'DeliveryWorkerProfile',
                    entityId: profile.id,
                    newValue: {
                        vehicleType: profile.vehicleType,
                        verificationStatus: 'PENDING',
                        submittedAt: verificationDocs.submittedAt,
                    },
                },
            });
            return { user, profile };
        });
        // Issue a short-lived revocable access JWT with updated DELIVERY_WORKER role & tokenVersion, and sync cookie
        const token = signAccessToken({
            id: result.user.id,
            role: result.user.role,
            tokenVersion: result.user.tokenVersion,
        });
        res.cookie('accessToken', token, getAccessCookieOptions(undefined, req));
        return res.status(200).json({
            success: true,
            message: 'Delivery Worker application submitted successfully. Administrator review is pending.',
            data: {
                accessToken: token,
                token,
                profileId: result.profile.id,
                verificationStatus: result.profile.verificationStatus,
                submittedAt: verificationDocs.submittedAt,
                user: serializeAuthUser(result.user),
            },
        });
    }
    catch (err) {
        return next(err);
    }
}
//# sourceMappingURL=onboarding.controller.js.map