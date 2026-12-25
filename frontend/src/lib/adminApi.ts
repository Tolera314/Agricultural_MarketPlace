import { authFetch } from './auth';
import { safeParseApiResponse, ApiClientError, getHumanReadableErrorMessage } from './errorHandler';

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface PagedResult<T> {
  items: T[];
  meta: PaginationMeta;
}

async function fetchAdminRaw<T>(path: string, options: RequestInit = {}): Promise<{ data: T; meta?: PaginationMeta }> {
  try {
    const res = await authFetch(path, options);

    const parsed = await safeParseApiResponse<T>(res);

    if (!parsed.ok) {
      throw new ApiClientError(parsed.error || {
        message: getHumanReadableErrorMessage(res.status),
        status: res.status,
      });
    }

    return {
      data: parsed.data as T,
      meta: (parsed as any).meta,
    };
  } catch (err: any) {
    if (err instanceof ApiClientError) {
      throw err;
    }
    throw new ApiClientError({
      code: 'NETWORK_ERROR',
      message: getHumanReadableErrorMessage(err),
      status: 0,
    });
  }
}

async function fetchAdmin<T>(path: string, options: RequestInit = {}): Promise<T> {
  const result = await fetchAdminRaw<T>(path, options);
  return result.data;
}

async function fetchAdminPaged<T>(path: string, options: RequestInit = {}): Promise<PagedResult<T>> {
  const result = await fetchAdminRaw<T[]>(path, options);
  const items = Array.isArray(result.data) ? result.data : [];
  return {
    items,
    meta: result.meta || {
      page: 1,
      limit: items.length || 25,
      total: items.length,
      totalPages: 1,
    },
  };
}

export interface DashboardData {
  metrics: {
    totalUsers?: number;
    activeUsers?: number;
    suspendedUsers?: number;
    totalFarmers: number;
    totalFarmersTrend: string | null;
    verifiedFarmers: number;
    pendingFarmers: number;
    totalBuyers: number;
    totalBuyersTrend: string | null;
    totalWorkers?: number;
    verifiedWorkers?: number;
    pendingWorkers?: number;
    availableWorkers?: number;
    totalProducts?: number;
    activeProducts?: number;
    lowStockProducts?: number;
    totalOrders: number;
    pendingOrders?: number;
    completedOrders?: number;
    cancelledOrders?: number;
    totalOrdersTrend: string | null;
    totalDeliveries?: number;
    activeDeliveries?: number;
    completedDeliveries?: number;
    totalRevenue: number;
    totalRevenueFormatted: string;
    totalRevenueTrend: string | null;
    refundedTotal?: number;
    platformCommission: number;
    pendingApprovalCount?: number;
    pendingCashReconciliations?: number;
    openDisputes?: number;
    openReportsCount?: number;
    openSupportTicketsCount?: number;
  };
  chartData: Array<{
    day: string;
    date: string;
    local: number;
    intercity: number;
  }>;
  topProducts: Array<{
    id: string;
    name: string;
    soldCount: number;
    image: string | null;
  }>;
  recentOrders: Array<{
    id: string;
    title: string;
    route: string;
    priceFormatted: string;
    status: string;
    rawStatus: string;
    date: string;
    tradeType: string;
    image: string | null;
  }>;
  recentActivity?: Array<{
    id: string;
    actorName: string;
    actorRole: string;
    action: string;
    entityType: string;
    entityId: string;
    reason?: string | null;
    occurredAt: string;
  }>;
  systemAlerts: Array<{
    id: string;
    type: string;
    message: string;
    time: string;
    link: string;
  }>;
}

function buildQueryString(params?: Record<string, string | number | boolean | undefined | null>): string {
  if (!params) return '';
  const q = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && String(value) !== '') {
      q.set(key, String(value));
    }
  });
  return q.toString();
}

export const adminApi = {
  // Dashboard
  getDashboard: (periodOrFilter: string | { period?: string; startDate?: string; endDate?: string } = '7d') => {
    const q =
      typeof periodOrFilter === 'string'
        ? `period=${encodeURIComponent(periodOrFilter)}`
        : buildQueryString(periodOrFilter);
    return fetchAdmin<DashboardData>(`/api/admin/dashboard${q ? `?${q}` : ''}`);
  },

  // Unified Users Directory
  getUsers: (params?: {
    role?: string;
    status?: string;
    verified?: string;
    search?: string;
    startDate?: string;
    endDate?: string;
    page?: number;
    limit?: number;
  }) => {
    const q = buildQueryString(params);
    return fetchAdminPaged<any>(`/api/admin/users${q ? `?${q}` : ''}`);
  },
  getUserById: (id: string) => fetchAdmin<any>(`/api/admin/users/${encodeURIComponent(id)}`),
  updateUserStatus: (id: string, isActive: boolean, reason: string) =>
    fetchAdmin<any>(`/api/admin/users/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive, reason }),
    }),

  // Products
  getProducts: (params?: {
    categoryId?: string;
    status?: string;
    search?: string;
    stock?: string;
    intercityEligible?: string;
    startDate?: string;
    endDate?: string;
    page?: number;
    limit?: number;
  }) => {
    const q = buildQueryString(params);
    return fetchAdmin<any[]>(`/api/admin/products${q ? `?${q}` : ''}`);
  },
  getProductsPaged: (params?: {
    categoryId?: string;
    status?: string;
    search?: string;
    stock?: string;
    intercityEligible?: string;
    startDate?: string;
    endDate?: string;
    page?: number;
    limit?: number;
  }) => {
    const q = buildQueryString(params);
    return fetchAdminPaged<any>(`/api/admin/products${q ? `?${q}` : ''}`);
  },
  getProductById: (id: string) => fetchAdmin<any>(`/api/admin/products/${encodeURIComponent(id)}`),
  updateProductStatus: (id: string, status: string, reason: string) =>
    fetchAdmin<any>(`/api/admin/products/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, reason }),
    }),

  // Farmers
  getFarmers: (params?: { status?: string; search?: string; startDate?: string; endDate?: string; page?: number; limit?: number }) => {
    const q = buildQueryString(params);
    return fetchAdmin<any[]>(`/api/admin/farmers${q ? `?${q}` : ''}`);
  },
  getFarmersPaged: (params?: { status?: string; search?: string; startDate?: string; endDate?: string; page?: number; limit?: number }) => {
    const q = buildQueryString(params);
    return fetchAdminPaged<any>(`/api/admin/farmers${q ? `?${q}` : ''}`);
  },
  getFarmerById: (id: string) => fetchAdmin<any>(`/api/admin/farmers/${encodeURIComponent(id)}`),
  verifyFarmer: (id: string, status: string, note: string) =>
    fetchAdmin<any>(`/api/admin/farmers/${id}/verify`, {
      method: 'PATCH',
      body: JSON.stringify({ status, note }),
    }),

  // Buyers
  getBuyers: (params?: { search?: string; status?: string; startDate?: string; endDate?: string; page?: number; limit?: number }) => {
    const q = buildQueryString(params);
    return fetchAdmin<any[]>(`/api/admin/buyers${q ? `?${q}` : ''}`);
  },
  getBuyersPaged: (params?: { search?: string; status?: string; startDate?: string; endDate?: string; page?: number; limit?: number }) => {
    const q = buildQueryString(params);
    return fetchAdminPaged<any>(`/api/admin/buyers${q ? `?${q}` : ''}`);
  },
  getBuyerById: (id: string) => fetchAdmin<any>(`/api/admin/buyers/${encodeURIComponent(id)}`),
  updateBuyerStatus: (id: string, isActive: boolean, reason: string) =>
    fetchAdmin<any>(`/api/admin/buyers/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive, reason }),
    }),

  // Delivery Workers
  getWorkers: (params?: { status?: string; availability?: string; search?: string; startDate?: string; endDate?: string; page?: number; limit?: number }) => {
    const q = buildQueryString(params);
    return fetchAdmin<any[]>(`/api/admin/workers${q ? `?${q}` : ''}`);
  },
  getWorkersPaged: (params?: { status?: string; availability?: string; search?: string; startDate?: string; endDate?: string; page?: number; limit?: number }) => {
    const q = buildQueryString(params);
    return fetchAdminPaged<any>(`/api/admin/workers${q ? `?${q}` : ''}`);
  },
  getWorkerById: (id: string) => fetchAdmin<any>(`/api/admin/workers/${encodeURIComponent(id)}`),
  verifyWorker: (id: string, status: string, reason: string) =>
    fetchAdmin<any>(`/api/admin/workers/${id}/verify`, {
      method: 'PATCH',
      body: JSON.stringify({ status, reason }),
    }),

  // Orders
  getOrders: (params?: { tradeType?: string; status?: string; paymentStatus?: string; search?: string; page?: number; limit?: number }) => {
    const q = buildQueryString(params);
    return fetchAdmin<any[]>(`/api/admin/orders${q ? `?${q}` : ''}`);
  },
  getOrdersPaged: (params?: { tradeType?: string; status?: string; paymentStatus?: string; startDate?: string; endDate?: string; search?: string; page?: number; limit?: number }) => {
    const q = buildQueryString(params);
    return fetchAdminPaged<any>(`/api/admin/orders${q ? `?${q}` : ''}`);
  },
  getOrderById: (id: string) => fetchAdmin<any>(`/api/admin/orders/${id}`),
  updateOrderStatus: (id: string, status: string, reason: string) =>
    fetchAdmin<any>(`/api/admin/orders/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, reason }),
    }),
  refundOrder: (id: string, reason: string, amount?: number) =>
    fetchAdmin<any>(`/api/admin/orders/${encodeURIComponent(id)}/refund`, {
      method: 'POST',
      body: JSON.stringify({ reason, ...(amount !== undefined ? { amount } : {}) }),
    }),

  // Intercity Trade
  getIntercityRoutes: () => fetchAdmin<any[]>('/api/admin/intercity/routes'),
  getIntercityApprovals: () => fetchAdmin<any[]>('/api/admin/intercity/approvals'),
  decideIntercityApproval: (id: string, decision: 'APPROVED' | 'REJECTED', notes: string) =>
    fetchAdmin<any>(`/api/admin/intercity/approvals/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ decision, notes }),
    }),

  // Markets & Cities
  getMarketsAndCities: () => fetchAdmin<{ cities: any[]; markets: any[] }>('/api/admin/markets'),

  // Financial Ledger & Reconciliation
  getTransactions: (params?: {
    page?: number;
    limit?: number;
    status?: string;
    method?: string;
    search?: string;
    startDate?: string;
    endDate?: string;
  }) => {
    const q = buildQueryString(params);
    return fetchAdmin<{
      summary?: {
        completedVolume: number;
        totalCommission: number;
        refundedVolume: number;
        pendingVolume: number;
        failedCount: number;
      };
      transactions: any[];
      reconciliations: any[];
      meta?: PaginationMeta;
    }>(`/api/admin/transactions${q ? `?${q}` : ''}`);
  },
  decideReconciliation: (id: string, decision: 'APPROVED' | 'REJECTED', notes?: string) =>
    fetchAdmin<any>(`/api/admin/transactions/reconciliations/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ decision, notes }),
    }),

  // Reports
  getReports: (periodOrFilter: string | { period?: string; startDate?: string; endDate?: string } = '7d') => {
    const q =
      typeof periodOrFilter === 'string'
        ? `period=${encodeURIComponent(periodOrFilter)}`
        : buildQueryString(periodOrFilter);
    return fetchAdmin<any>(`/api/admin/reports${q ? `?${q}` : ''}`);
  },

  // Support Tickets & Order Disputes
  getSupportTickets: (params?: { status?: string; category?: string; page?: number; limit?: number }) => {
    const q = buildQueryString(params);
    return fetchAdminPaged<any>(`/api/admin/support-tickets${q ? `?${q}` : ''}`);
  },
  updateSupportTicket: (id: string, payload: { status?: string; reply?: string }) =>
    fetchAdmin<any>(`/api/admin/support-tickets/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  getDisputes: (params?: { status?: string; search?: string; page?: number; limit?: number }) => {
    const q = buildQueryString(params);
    return fetchAdmin<{
      items: any[];
      counts: { open: number; underReview: number; resolved: number };
      meta: PaginationMeta;
    }>(`/api/admin/disputes${q ? `?${q}` : ''}`);
  },
  resolveDispute: (id: string, payload: { status?: string; resolution: string }) =>
    fetchAdmin<any>(`/api/admin/disputes/${encodeURIComponent(id)}/resolve`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  // Notifications & Announcements
  getNotifications: (params?: { unreadOnly?: boolean; page?: number; limit?: number }) => {
    const q = buildQueryString(params);
    return fetchAdmin<{ items: any[]; unreadCount: number; meta: PaginationMeta }>(
      `/api/admin/notifications${q ? `?${q}` : ''}`
    );
  },
  markNotificationRead: (id: string) =>
    fetchAdmin<any>(`/api/admin/notifications/${encodeURIComponent(id)}/read`, { method: 'PATCH' }),
  markAllNotificationsRead: () =>
    fetchAdmin<any>('/api/admin/notifications/read-all', { method: 'POST' }),
  sendAnnouncement: (payload: { title: string; message: string; targetRole?: string }) =>
    fetchAdmin<{ recipientCount: number; targetRole: string; title: string }>(
      '/api/admin/notifications/announce',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  // Settings
  getSettings: () =>
    fetchAdmin<{
      pricingRules: any[];
      platform: any;
      policies?: any;
      notifications?: any;
      limits?: any;
    }>('/api/admin/settings'),
  updatePricingRule: (id: string, value: number, isActive: boolean) =>
    fetchAdmin<any>(`/api/admin/settings/pricing-rules/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ value, isActive }),
    }),

  // Audit Logs
  getAuditLogs: (params?: { limit?: number; page?: number; entityType?: string; action?: string }) => {
    const q = buildQueryString(params);
    return fetchAdmin<any[]>(`/api/admin/audit-logs${q ? `?${q}` : ''}`);
  },

  // Safety & Content Moderation Reports
  getModerationReports: (params?: {
    status?: string;
    targetType?: string;
    reasonCategory?: string;
    fromDate?: string;
    toDate?: string;
    page?: number;
    limit?: number;
  }) => {
    const q = buildQueryString(params);
    return fetchAdmin<{
      items: any[];
      total: number;
      page: number;
      limit: number;
      totalPages: number;
      counts: { pending: number; underReview: number };
    }>(`/api/admin/moderation/reports${q ? `?${q}` : ''}`);
  },

  getModerationReportDetail: (reportId: string) =>
    fetchAdmin<{ report: any; auditHistory: any[] }>(
      `/api/admin/moderation/reports/${encodeURIComponent(reportId)}`
    ),

  moderateReport: (
    reportId: string,
    payload: {
      status?: 'PENDING' | 'UNDER_REVIEW' | 'RESOLVED' | 'DISMISSED';
      action?:
        | 'NONE'
        | 'DISMISS'
        | 'HIDE_LISTING'
        | 'RESTORE_LISTING'
        | 'HIDE_POST'
        | 'RESTORE_POST'
        | 'HIDE_COMMENT'
        | 'RESTORE_COMMENT'
        | 'HIDE_REVIEW'
        | 'RESTORE_REVIEW'
        | 'SUSPEND_FARMER'
        | 'SUSPEND_WORKER'
        | 'DEACTIVATE_BUYER';
      resolution?: string;
      investigationNotes?: string;
      assignedToId?: string | null;
      reviewId?: string;
    }
  ) =>
    fetchAdmin<any>(`/api/admin/moderation/reports/${encodeURIComponent(reportId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  moderateReview: (
    reviewId: string,
    payload: { status: 'PUBLISHED' | 'HIDDEN' | 'MODERATED'; reason?: string }
  ) =>
    fetchAdmin<any>(`/api/admin/moderation/reviews/${encodeURIComponent(reviewId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  getCategories: (params?: { search?: string; includeInactive?: boolean }) => {
    const q = buildQueryString({
      search: params?.search,
      includeInactive: params?.includeInactive,
    });
    return fetchAdmin<ManagedCategoryItem[]>(`/api/admin/categories${q ? `?${q}` : ''}`);
  },

  createCategory: (payload: CategoryUpsertPayload) =>
    fetchAdmin<ManagedCategoryItem>('/api/admin/categories', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateCategory: (id: string, payload: Partial<CategoryUpsertPayload>) =>
    fetchAdmin<ManagedCategoryItem>(`/api/admin/categories/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteCategory: (id: string) =>
    fetchAdmin<{ deletedId: string; name: string }>(`/api/admin/categories/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
};

export interface ManagedCategoryItem {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  iconUrl: string | null;
  image: string;
  isActive: boolean;
  totalListingsCount: number;
  activeListingsCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface CategoryUpsertPayload {
  name: string;
  slug?: string;
  description?: string | null;
  iconUrl?: string | null;
  isActive?: boolean;
}
