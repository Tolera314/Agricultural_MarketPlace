import { CategoryService } from '../services/category.service.js';
import { uploadToCloudinary, validateFileBuffer } from '../services/cloudinary.service.js';
export async function handleUploadCategoryImage(req, res, next) {
    try {
        const actorId = req.auth?.sub || 'admin';
        if (!req.file || !req.file.buffer) {
            return res.status(400).json({
                success: false,
                error: { field: 'file', message: 'Please select an image file to upload.' },
            });
        }
        validateFileBuffer(req.file.buffer, req.file.originalname, req.file.mimetype, {
            allowedMimes: ['image/jpeg', 'image/png', 'image/webp'],
            maxSizeBytes: 5 * 1024 * 1024,
            fieldName: 'file',
        });
        const uploaded = await uploadToCloudinary(req.file.buffer, {
            folder: 'agrimarket/categories',
            resourceType: 'image',
            tags: ['category_image', `admin_${actorId}`],
        });
        return res.status(201).json({
            success: true,
            message: 'Category image uploaded successfully.',
            data: {
                secureUrl: uploaded.secureUrl,
                publicId: uploaded.publicId,
                format: uploaded.format,
                bytes: uploaded.bytes,
            },
        });
    }
    catch (err) {
        return next(err);
    }
}
function paramId(req) {
    const raw = req.params.id;
    if (Array.isArray(raw))
        return raw[0] || '';
    return raw || '';
}
export async function handleListCategories(req, res, next) {
    try {
        const search = typeof req.query.search === 'string' ? req.query.search : undefined;
        const includeInactive = req.query.includeInactive !== 'false';
        const categories = await CategoryService.listCategories({
            includeInactive,
            ...(search ? { search } : {}),
        });
        return res.json({ success: true, data: categories });
    }
    catch (err) {
        return next(err);
    }
}
export async function handleCreateCategory(req, res, next) {
    try {
        const actorId = req.auth?.sub;
        const { name, slug, description, iconUrl, isActive } = req.body ?? {};
        const created = await CategoryService.createCategory({ name, slug, description, iconUrl, isActive }, actorId);
        return res.status(201).json({
            success: true,
            message: `Category "${created.name}" created successfully.`,
            data: created,
        });
    }
    catch (err) {
        return next(err);
    }
}
export async function handleUpdateCategory(req, res, next) {
    try {
        const id = paramId(req);
        const actorId = req.auth?.sub;
        const { name, slug, description, iconUrl, isActive } = req.body ?? {};
        const updated = await CategoryService.updateCategory(id, { name, slug, description, iconUrl, isActive }, actorId);
        return res.json({
            success: true,
            message: `Category "${updated.name}" updated successfully.`,
            data: updated,
        });
    }
    catch (err) {
        return next(err);
    }
}
export async function handleDeleteCategory(req, res, next) {
    try {
        const id = paramId(req);
        const actorId = req.auth?.sub;
        const deleted = await CategoryService.deleteCategory(id, actorId);
        return res.json({
            success: true,
            message: `Category "${deleted.name}" deactivated successfully.`,
            data: deleted,
        });
    }
    catch (err) {
        return next(err);
    }
}
//# sourceMappingURL=category.controller.js.map