import { authFetch } from './auth';
import { safeParseApiResponse, ApiClientError, getHumanReadableErrorMessage } from './errorHandler';

export interface PaginationMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface PaginatedResult<T> {
  items: T[];
  meta: PaginationMeta;
  summary?: any;
}

async function fetchAdmin<T>(path: string, options: RequestInit = {}): Promise<T> {
  try {
    const res = await authFetch(path, options);

    const parsed = await safeParseApiResponse<T>(res);

    if (!parsed.ok) {
      throw new ApiClientError(parsed.error || {
        message: getHumanReadableErrorMessage(res.status),
        status: res.status,
      });
    }

    return parsed.data as T;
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

async function fetchAdminPaginated<T>(
  path: string,
  options: RequestInit = {},
  fallbackLimit = 20
): Promise<PaginatedResult<T>> {
  try {
    const res = await authFetch(path, options);
    const parsed = await safeParseApiResponse<T[]>(res);

    if (!parsed.ok) {
      throw new ApiClientError(parsed.error || {
        message: getHumanReadableErrorMessage(res.status),
        status: res.status,
      });
    }

    const items = Array.isArray(parsed.data) ? parsed.data : [];
    const meta: PaginationMeta = parsed.meta || {
      total: items.length,
      page: 1,
      limit: fallbackLimit,
      totalPages: 1,
    };

    return {
      items,
      meta,
      ...(parsed.summary !== undefined ? { summary: parsed.summary } : {}),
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

export interface DashboardData {
  metrics: {
    totalFarmers: number;
    totalFarmersTrend: string;
    verifiedFarmers: number;
    pendingFarmers: number;
    totalBuyers: number;
    totalBuyersTrend: string;
    totalOrders: number;
    totalOrdersTrend: string;
    totalRevenue: number;
    totalRevenueFormatted: string;
    totalRevenueTrend: string;
    platformCommission: number;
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
  getDashboard: (period = '7d') => fetchAdmin<DashboardData>(`/api/admin/dashboard?period=${period}`),

  // Products
  getProducts: (params?: { categoryId?: string; status?: string; search?: string; stock?: string; page?: number; limit?: number }) => {
    const q = buildQueryString(params);
    return fetchAdmin<any[]>(`/api/admin/products${q ? `?${q}` : ''}`);
  },
  getProductsPaginated: (params?: { categoryId?: string; status?: string; search?: string; stock?: string; page?: number; limit?: number }) => {
    const q = buildQueryString(params);
    return fetchAdminPaginated<any>(`/api/admin/products${q ? `?${q}` : ''}`, {}, params?.limit || 20);
  },
  updateProductStatus: (id: string, status: string, reason: string) =>
    fetchAdmin<any>(`/api/admin/products/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, reason }),
    }),

  // Farmers
  getFarmers: (params?: { status?: string; search?: string; page?: number; limit?: number }) => {
    const q = buildQueryString(params);
    return fetchAdmin<any[]>(`/api/admin/farmers${q ? `?${q}` : ''}`);
  },
  getFarmersPaginated: (params?: { status?: string; search?: string; page?: number; limit?: number }) => {
    const q = buildQueryString(params);
    return fetchAdminPaginated<any>(`/api/admin/farmers${q ? `?${q}` : ''}`, {}, params?.limit || 20);
  },
  verifyFarmer: (id: string, status: string, note: string) =>
    fetchAdmin<any>(`/api/admin/farmers/${id}/verify`, {
      method: 'PATCH',
      body: JSON.stringify({ status, note }),
    }),

  // Buyers
  getBuyers: (params?: { search?: string; page?: number; limit?: number }) => {
    const q = buildQueryString(params);
    return fetchAdmin<any[]>(`/api/admin/buyers${q ? `?${q}` : ''}`);
  },
  getBuyersPaginated: (params?: { search?: string; page?: number; limit?: number }) => {
    const q = buildQueryString(params);
    return fetchAdminPaginated<any>(`/api/admin/buyers${q ? `?${q}` : ''}`, {}, params?.limit || 20);
  },
  updateBuyerStatus: (id: string, isActive: boolean, reason: string) =>
    fetchAdmin<any>(`/api/admin/buyers/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive, reason }),
    }),

  // Delivery Workers
  getWorkers: (params?: { status?: string; availability?: string; search?: string; page?: number; limit?: number }) => {
    const q = buildQueryString(params);
    return fetchAdmin<any[]>(`/api/admin/workers${q ? `?${q}` : ''}`);
  },
  getWorkersPaginated: (params?: { status?: string; availability?: string; search?: string; page?: number; limit?: number }) => {
    const q = buildQueryString(params);
    return fetchAdminPaginated<any>(`/api/admin/workers${q ? `?${q}` : ''}`, {}, params?.limit || 20);
  },
  verifyWorker: (id: string, status: string, reason: string) =>
    fetchAdmin<any>(`/api/admin/workers/${id}/verify`, {
      method: 'PATCH',
      body: JSON.stringify({ status, reason }),
    }),

  // Orders
  getOrders: (params?: { tradeType?: string; status?: string; search?: string; page?: number; limit?: number }) => {
    const q = buildQueryString(params);
    return fetchAdmin<any[]>(`/api/admin/orders${q ? `?${q}` : ''}`);
  },
  getOrdersPaginated: (params?: { tradeType?: string; status?: string; search?: string; page?: number; limit?: number }) => {
    const q = buildQueryString(params);
    return fetchAdminPaginated<any>(`/api/admin/orders${q ? `?${q}` : ''}`, {}, params?.limit || 20);
  },
  getOrderById: (id: string) => fetchAdmin<any>(`/api/admin/orders/${id}`),
  updateOrderStatus: (id: string, status: string, reason: string) =>
    fetchAdmin<any>(`/api/admin/orders/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, reason }),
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

  // Financial Ledger, Farmer Withdrawals & COD Reconciliation
  getTransactions: (params?: { withdrawalStatus?: string; page?: number; limit?: number }) => {
    const q = buildQueryString(params);
    return fetchAdmin<{ transactions: any[]; reconciliations: any[]; withdrawals?: any[] }>(
      `/api/admin/transactions${q ? `?${q}` : ''}`
    );
  },
  getPaymentTransactions: (params?: { page?: number; limit?: number; status?: string; method?: string; search?: string }) => {
    const q = buildQueryString(params);
    return fetchAdminPaginated<any>(`/api/admin/transactions/payments${q ? `?${q}` : ''}`, {}, params?.limit || 20);
  },
  getCashReconciliations: (params?: { page?: number; limit?: number; status?: string; search?: string }) => {
    const q = buildQueryString(params);
    return fetchAdminPaginated<any>(`/api/admin/transactions/reconciliations${q ? `?${q}` : ''}`, {}, params?.limit || 20);
  },
  decideReconciliation: (id: string, decision: 'APPROVED' | 'REJECTED', notes?: string) =>
    fetchAdmin<any>(`/api/admin/transactions/reconciliations/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ decision, notes }),
    }),
  getWithdrawals: (params?: { status?: string; search?: string; page?: number; limit?: number }) => {
    const q = buildQueryString(params);
    return fetchAdmin<{ withdrawals: any[]; meta: PaginationMeta; summary?: any }>(
      `/api/admin/withdrawals${q ? `?${q}` : ''}`
    );
  },
  decideWithdrawal: (
    id: string,
    decision: 'APPROVE' | 'REJECT',
    payload: { externalTransferRef?: string; notes?: string }
  ) =>
    fetchAdmin<any>(`/api/admin/withdrawals/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ decision, ...payload }),
    }),

  // Reports
  getReports: (period = '7d') => fetchAdmin<any>(`/api/admin/reports?period=${period}`),

  // Settings
  getSettings: () => fetchAdmin<{ pricingRules: any[]; platform: any }>('/api/admin/settings'),
  updatePricingRule: (id: string, value: number, isActive: boolean) =>
    fetchAdmin<any>(`/api/admin/settings/pricing-rules/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ value, isActive }),
    }),

  // Audit Logs
  getAuditLogs: (params?: { page?: number; limit?: number; entityType?: string; search?: string }) => {
    const q = buildQueryString(params);
    return fetchAdmin<any[]>(`/api/admin/audit-logs${q ? `?${q}` : ''}`);
  },
  getAuditLogsPaginated: (params?: { page?: number; limit?: number; entityType?: string; search?: string }) => {
    const q = buildQueryString(params);
    return fetchAdminPaginated<any>(`/api/admin/audit-logs${q ? `?${q}` : ''}`, {}, params?.limit || 20);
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
      counts: { pending: number; underReview: number; resolved?: number; dismissed?: number };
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
      reviewId?: string;
    }
  ) =>
    fetchAdmin<any>(`/api/admin/moderation/reports/${encodeURIComponent(reportId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  getModerationReviews: (params?: {
    status?: string;
    targetRole?: string;
    search?: string;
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
      counts: { published: number; hidden: number; moderated: number };
    }>(`/api/admin/moderation/reviews${q ? `?${q}` : ''}`);
  },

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

  uploadCategoryImage: async (file: File): Promise<{ secureUrl: string; publicId: string }> => {
    const fd = new FormData();
    fd.append('file', file);
    const res = await authFetch('/api/admin/categories/upload-image', {
      method: 'POST',
      body: fd,
    });
    const parsed = await safeParseApiResponse<{ secureUrl: string; publicId: string }>(res);
    if (!parsed.ok) {
      throw new ApiClientError(parsed.error || {
        message: getHumanReadableErrorMessage(res.status),
        status: res.status,
      });
    }
    return parsed.data as { secureUrl: string; publicId: string };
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

  refundOrder: (orderId: string, payload: { amount?: number; reason: string }) =>
    fetchAdmin<any>(`/api/admin/orders/${encodeURIComponent(orderId)}/refund`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getSupportTickets: (params?: { status?: string; search?: string; page?: number; limit?: number }) => {
    const q = buildQueryString(params);
    return fetchAdmin<any[]>(`/api/admin/support-tickets${q ? `?${q}` : ''}`);
  },
  getSupportTicketsPaginated: (params?: { status?: string; category?: string; search?: string; page?: number; limit?: number }) => {
    const q = buildQueryString(params);
    return fetchAdminPaginated<any>(`/api/admin/support-tickets${q ? `?${q}` : ''}`, {}, params?.limit || 20);
  },

  updateSupportTicket: (id: string, payload: { status?: string; reply?: string }) =>
    fetchAdmin<any>(`/api/admin/support-tickets/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
};

export interface ManagedCategoryItem {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  iconUrl: string | null;
  image: string | null;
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
