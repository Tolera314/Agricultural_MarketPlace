import { AuditAction } from '@prisma/client';
import prisma from '../config/prisma.js';
import { AdminService } from './admin.service.js';
import { deleteFromCloudinary, extractCloudinaryPublicId, resolveRealMediaUrl } from './cloudinary.service.js';
import { ConflictError, NotFoundError, ValidationError } from '../utils/errors.js';
export { resolveRealMediaUrl };
export function resolveCategoryImage(_slug, iconUrl) {
    return resolveRealMediaUrl(iconUrl);
}
export function slugifyCategoryName(raw) {
    return raw
        .trim()
        .toLowerCase()
        .replace(/&/g, ' ')
        .replace(/[^a-z0-9\s-]/g, '')
        .replace(/\s+/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '');
}
function normalizeAndValidateIconUrl(iconUrl) {
    if (iconUrl === undefined)
        return undefined;
    if (iconUrl === null)
        return null;
    const trimmed = String(iconUrl).trim();
    if (!trimmed)
        return null;
    if (trimmed.startsWith('/api/onboarding/documents/') && !trimmed.includes('..')) {
        return trimmed;
    }
    if (trimmed.startsWith('/')) {
        throw new ValidationError('Category image must be uploaded (Cloudinary or https URL).', 'iconUrl');
    }
    try {
        const parsed = new URL(trimmed);
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
            throw new ValidationError('Category image URL must use http or https.', 'iconUrl');
        }
        return parsed.toString();
    }
    catch (err) {
        if (err instanceof ValidationError)
            throw err;
        throw new ValidationError('Please upload a category image or provide a valid https image URL.', 'iconUrl');
    }
}
export class CategoryService {
    /**
     * Lists categories for Admin/SuperAdmin management with exact DB total and active counts.
     */
    static async listCategories(options) {
        const includeInactive = options?.includeInactive ?? true;
        const search = options?.search?.trim();
        const where = {};
        if (!includeInactive) {
            where.isActive = true;
        }
        if (search) {
            where.OR = [
                { name: { contains: search, mode: 'insensitive' } },
                { slug: { contains: search, mode: 'insensitive' } },
                { description: { contains: search, mode: 'insensitive' } },
            ];
        }
        const [categories, activeCounts] = await Promise.all([
            prisma.category.findMany({
                where,
                include: {
                    _count: {
                        select: { productListings: true },
                    },
                },
                orderBy: { name: 'asc' },
            }),
            prisma.productListing.groupBy({
                by: ['categoryId'],
                where: {
                    status: 'ACTIVE',
                    stockQuantity: { gt: 0 },
                    farmerProfile: { verificationStatus: 'VERIFIED' },
                },
                _count: { id: true },
            }),
        ]);
        const activeCountMap = new Map(activeCounts.map((row) => [row.categoryId, row._count.id]));
        return categories.map((c) => ({
            id: c.id,
            name: c.name,
            slug: c.slug,
            description: c.description,
            iconUrl: c.iconUrl,
            image: resolveCategoryImage(c.slug, c.iconUrl),
            isActive: c.isActive,
            totalListingsCount: c._count.productListings,
            activeListingsCount: c.isActive ? (activeCountMap.get(c.id) ?? 0) : 0,
            createdAt: c.createdAt,
            updatedAt: c.updatedAt,
        }));
    }
    /**
     * Creates a new marketplace category and records an immutable audit trail entry.
     */
    static async createCategory(input, actorId) {
        const cleanName = String(input.name || '').trim();
        if (cleanName.length < 2 || cleanName.length > 60) {
            throw new ValidationError('Category name must be between 2 and 60 characters.', 'name');
        }
        const cleanSlug = slugifyCategoryName(input.slug ? String(input.slug) : cleanName);
        if (!cleanSlug || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(cleanSlug)) {
            throw new ValidationError('Category slug must contain lowercase letters, numbers, or hyphens.', 'slug');
        }
        const existing = await prisma.category.findFirst({
            where: {
                OR: [
                    { name: { equals: cleanName, mode: 'insensitive' } },
                    { slug: cleanSlug },
                ],
            },
            select: { id: true, name: true, slug: true },
        });
        if (existing) {
            if (existing.slug === cleanSlug) {
                throw new ConflictError(`A category with slug "${cleanSlug}" already exists.`, 'CATEGORY_SLUG_EXISTS', 'slug');
            }
            throw new ConflictError(`A category named "${cleanName}" already exists.`, 'CATEGORY_NAME_EXISTS', 'name');
        }
        const cleanIconUrl = normalizeAndValidateIconUrl(input.iconUrl);
        const cleanDescription = input.description === undefined || input.description === null
            ? null
            : String(input.description).trim() || null;
        const created = await prisma.category.create({
            data: {
                name: cleanName,
                slug: cleanSlug,
                description: cleanDescription,
                iconUrl: cleanIconUrl ?? null,
                isActive: input.isActive !== undefined ? Boolean(input.isActive) : true,
            },
        });
        await AdminService.logAction({
            actorId,
            action: AuditAction.CREATE,
            entityType: 'Category',
            entityId: created.id,
            newValue: {
                name: created.name,
                slug: created.slug,
                iconUrl: created.iconUrl,
                isActive: created.isActive,
            },
            reason: `Created marketplace category "${created.name}"`,
        });
        return {
            id: created.id,
            name: created.name,
            slug: created.slug,
            description: created.description,
            iconUrl: created.iconUrl,
            image: resolveCategoryImage(created.slug, created.iconUrl),
            isActive: created.isActive,
            totalListingsCount: 0,
            activeListingsCount: 0,
            createdAt: created.createdAt,
            updatedAt: created.updatedAt,
        };
    }
    /**
     * Updates category metadata, visibility, or custom icon URL cleanly.
     */
    static async updateCategory(id, input, actorId) {
        const existing = await prisma.category.findUnique({
            where: { id },
            include: { _count: { select: { productListings: true } } },
        });
        if (!existing) {
            throw new NotFoundError('category', 'CATEGORY_NOT_FOUND', 'id');
        }
        const updateData = {};
        if (input.name !== undefined) {
            const cleanName = String(input.name).trim();
            if (cleanName.length < 2 || cleanName.length > 60) {
                throw new ValidationError('Category name must be between 2 and 60 characters.', 'name');
            }
            const duplicateName = await prisma.category.findFirst({
                where: {
                    id: { not: id },
                    name: { equals: cleanName, mode: 'insensitive' },
                },
                select: { id: true },
            });
            if (duplicateName) {
                throw new ConflictError(`Another category named "${cleanName}" already exists.`, 'CATEGORY_NAME_EXISTS', 'name');
            }
            updateData.name = cleanName;
        }
        if (input.slug !== undefined) {
            const cleanSlug = slugifyCategoryName(String(input.slug));
            if (!cleanSlug || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(cleanSlug)) {
                throw new ValidationError('Category slug must contain lowercase letters, numbers, or hyphens.', 'slug');
            }
            const duplicateSlug = await prisma.category.findFirst({
                where: {
                    id: { not: id },
                    slug: cleanSlug,
                },
                select: { id: true },
            });
            if (duplicateSlug) {
                throw new ConflictError(`Another category with slug "${cleanSlug}" already exists.`, 'CATEGORY_SLUG_EXISTS', 'slug');
            }
            updateData.slug = cleanSlug;
        }
        if (input.description !== undefined) {
            updateData.description = input.description === null ? null : String(input.description).trim() || null;
        }
        if (input.iconUrl !== undefined) {
            updateData.iconUrl = normalizeAndValidateIconUrl(input.iconUrl);
        }
        if (input.isActive !== undefined) {
            updateData.isActive = Boolean(input.isActive);
        }
        if (Object.keys(updateData).length === 0) {
            throw new ValidationError('At least one category field must be provided for update.');
        }
        const updated = await prisma.category.update({
            where: { id },
            data: updateData,
            include: { _count: { select: { productListings: true } } },
        });
        if (updateData.iconUrl !== undefined &&
            existing.iconUrl &&
            existing.iconUrl !== updateData.iconUrl) {
            const oldPublicId = extractCloudinaryPublicId(existing.iconUrl);
            if (oldPublicId && oldPublicId.startsWith('agrimarket/categories/')) {
                deleteFromCloudinary(oldPublicId, 'image').catch(() => { });
            }
        }
        const activeCount = updated.isActive
            ? await prisma.productListing.count({
                where: {
                    categoryId: updated.id,
                    status: 'ACTIVE',
                    stockQuantity: { gt: 0 },
                    farmerProfile: { verificationStatus: 'VERIFIED' },
                },
            })
            : 0;
        await AdminService.logAction({
            actorId,
            action: AuditAction.UPDATE,
            entityType: 'Category',
            entityId: updated.id,
            previousValue: {
                name: existing.name,
                slug: existing.slug,
                iconUrl: existing.iconUrl,
                isActive: existing.isActive,
            },
            newValue: {
                name: updated.name,
                slug: updated.slug,
                iconUrl: updated.iconUrl,
                isActive: updated.isActive,
            },
            reason: `Updated marketplace category "${updated.name}"`,
        });
        return {
            id: updated.id,
            name: updated.name,
            slug: updated.slug,
            description: updated.description,
            iconUrl: updated.iconUrl,
            image: resolveCategoryImage(updated.slug, updated.iconUrl),
            isActive: updated.isActive,
            totalListingsCount: updated._count.productListings,
            activeListingsCount: activeCount,
            createdAt: updated.createdAt,
            updatedAt: updated.updatedAt,
        };
    }
    /**
     * Soft-deactivates a marketplace category (`isActive = false`) to preserve historical
     * product listings, order snapshots, and analytics integrity.
     */
    static async deleteCategory(id, actorId) {
        const existing = await prisma.category.findUnique({
            where: { id },
            select: { id: true, name: true, slug: true, isActive: true },
        });
        if (!existing) {
            throw new NotFoundError('category', 'CATEGORY_NOT_FOUND', 'id');
        }
        const updated = existing.isActive
            ? await prisma.category.update({
                where: { id },
                data: { isActive: false },
                select: { id: true, name: true, slug: true, isActive: true },
            })
            : existing;
        await AdminService.logAction({
            actorId,
            action: AuditAction.UPDATE,
            entityType: 'Category',
            entityId: updated.id,
            previousValue: {
                name: existing.name,
                slug: existing.slug,
                isActive: existing.isActive,
            },
            newValue: {
                name: updated.name,
                slug: updated.slug,
                isActive: false,
            },
            reason: `Soft-deactivated marketplace category "${updated.name}"`,
        });
        return {
            deletedId: updated.id,
            id: updated.id,
            name: updated.name,
            isActive: false,
            deactivated: true,
        };
    }
}
//# sourceMappingURL=category.service.js.map