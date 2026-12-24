export declare const CATEGORY_IMAGE_MAP: Record<string, string>;
export declare function resolveCategoryImage(slug: string, iconUrl?: string | null): string;
export declare function slugifyCategoryName(raw: string): string;
export interface CategoryRecordDto {
    id: string;
    name: string;
    slug: string;
    description: string | null;
    iconUrl: string | null;
    image: string;
    isActive: boolean;
    totalListingsCount: number;
    activeListingsCount: number;
    createdAt: Date;
    updatedAt: Date;
}
export declare class CategoryService {
    /**
     * Lists categories for Admin/SuperAdmin management with exact DB total and active counts.
     */
    static listCategories(options?: {
        search?: string;
        includeInactive?: boolean;
    }): Promise<CategoryRecordDto[]>;
    /**
     * Creates a new marketplace category and records an immutable audit trail entry.
     */
    static createCategory(input: {
        name: string;
        slug?: string;
        description?: string | null;
        iconUrl?: string | null;
        isActive?: boolean;
    }, actorId?: string): Promise<CategoryRecordDto>;
    /**
     * Updates category metadata, visibility, or custom icon URL cleanly.
     */
    static updateCategory(id: string, input: {
        name?: string;
        slug?: string;
        description?: string | null;
        iconUrl?: string | null;
        isActive?: boolean;
    }, actorId?: string): Promise<CategoryRecordDto>;
    /**
     * Soft-deactivates a marketplace category (`isActive = false`) to preserve historical
     * product listings, order snapshots, and analytics integrity.
     */
    static deleteCategory(id: string, actorId?: string): Promise<{
        deletedId: string;
        id: string;
        name: string;
        isActive: boolean;
        deactivated: boolean;
    }>;
}
//# sourceMappingURL=category.service.d.ts.map