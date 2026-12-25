export const ADMIN_PERMISSIONS = [
  'admin:dashboard:read',
  'admin:users:read',
  'admin:users:manage',
  'admin:farmers:verify',
  'admin:buyers:manage',
  'admin:workers:verify',
  'admin:products:moderate',
  'admin:categories:manage',
  'admin:orders:read',
  'admin:orders:manage',
  'admin:transactions:read',
  'admin:transactions:reconcile',
  'admin:logistics:manage',
  'admin:disputes:manage',
  'admin:reports:moderate',
  'admin:notifications:send',
  'admin:settings:read',
  'admin:audit:read',
] as const;

export const SUPERADMIN_PERMISSIONS = [
  'superadmin:dashboard:read',
  'superadmin:admins:manage',
  'superadmin:roles:manage',
  'superadmin:settings:manage',
  'superadmin:financials:read',
  'superadmin:financials:adjust',
  'superadmin:audit:read',
  'superadmin:security:manage',
  'superadmin:system:monitor',
] as const;

export const FARMER_PERMISSIONS = [
  'farmer:profile:manage',
  'farmer:listings:manage',
  'farmer:orders:manage',
  'farmer:withdrawals:request',
  'farmer:posts:manage',
  'logistics:shipments:create',
  'reports:submit',
  'disputes:submit',
] as const;

export const BUYER_PERMISSIONS = [
  'buyer:profile:manage',
  'buyer:cart:manage',
  'buyer:orders:create',
  'buyer:payments:create',
  'reviews:create',
  'reports:submit',
  'disputes:submit',
] as const;

export const DELIVERY_WORKER_PERMISSIONS = [
  'driver:profile:manage',
  'driver:offers:manage',
  'driver:deliveries:update',
  'driver:reconciliation:submit',
  'logistics:shipments:deliver',
  'reports:submit',
] as const;

export type AdminPermission = (typeof ADMIN_PERMISSIONS)[number];
export type SuperadminPermission = (typeof SUPERADMIN_PERMISSIONS)[number];
export type AppPermission =
  | AdminPermission
  | SuperadminPermission
  | (typeof FARMER_PERMISSIONS)[number]
  | (typeof BUYER_PERMISSIONS)[number]
  | (typeof DELIVERY_WORKER_PERMISSIONS)[number];

export const ADMIN_PERMISSION_SET = new Set<string>(ADMIN_PERMISSIONS);
export const SUPERADMIN_PERMISSION_SET = new Set<string>(SUPERADMIN_PERMISSIONS);

export const ROLE_PERMISSION_MATRIX = {
  SUPERADMIN: [...SUPERADMIN_PERMISSIONS, ...ADMIN_PERMISSIONS] as readonly string[],
  ADMIN: [...ADMIN_PERMISSIONS] as readonly string[],
  FARMER: [...FARMER_PERMISSIONS] as readonly string[],
  BUYER: [...BUYER_PERMISSIONS] as readonly string[],
  DELIVERY_WORKER: [...DELIVERY_WORKER_PERMISSIONS] as readonly string[],
} as const;

export const PERMISSION_CATALOG: Array<{
  key: AdminPermission | SuperadminPermission;
  scope: 'ADMIN' | 'SUPERADMIN';
  group: string;
  description: string;
}> = [
  { key: 'admin:dashboard:read', scope: 'ADMIN', group: 'Dashboard', description: 'View operational KPIs, charts, and activity feeds' },
  { key: 'admin:users:read', scope: 'ADMIN', group: 'Users', description: 'Search and inspect farmer, buyer, and driver accounts' },
  { key: 'admin:users:manage', scope: 'ADMIN', group: 'Users', description: 'Suspend, reactivate, and restrict non-admin accounts' },
  { key: 'admin:farmers:verify', scope: 'ADMIN', group: 'Users', description: 'Approve or reject farmer KYC and farm verifications' },
  { key: 'admin:buyers:manage', scope: 'ADMIN', group: 'Users', description: 'Inspect buyers and apply permitted account restrictions' },
  { key: 'admin:workers:verify', scope: 'ADMIN', group: 'Users', description: 'Verify or reject delivery workers and inspect vehicles' },
  { key: 'admin:products:moderate', scope: 'ADMIN', group: 'Catalog', description: 'Approve, hide, archive, or remove marketplace listings' },
  { key: 'admin:categories:manage', scope: 'ADMIN', group: 'Catalog', description: 'Create, update, and toggle produce categories' },
  { key: 'admin:orders:read', scope: 'ADMIN', group: 'Orders', description: 'View order details, payment state, and delivery progress' },
  { key: 'admin:orders:manage', scope: 'ADMIN', group: 'Orders', description: 'Update order workflow status and trigger refunds' },
  { key: 'admin:transactions:read', scope: 'ADMIN', group: 'Finance', description: 'View payment ledger and reconciliation records' },
  { key: 'admin:transactions:reconcile', scope: 'ADMIN', group: 'Finance', description: 'Approve or reject driver cash reconciliations' },
  { key: 'admin:logistics:manage', scope: 'ADMIN', group: 'Logistics', description: 'Manage hubs, cities, intercity routes, and zone approvals' },
  { key: 'admin:disputes:manage', scope: 'ADMIN', group: 'Moderation', description: 'Investigate and resolve local and intercity disputes' },
  { key: 'admin:reports:moderate', scope: 'ADMIN', group: 'Moderation', description: 'Moderate user/post/listing reports, tickets, and exports' },
  { key: 'admin:notifications:send', scope: 'ADMIN', group: 'Communications', description: 'Send operational notices and platform announcements' },
  { key: 'admin:settings:read', scope: 'ADMIN', group: 'Configuration', description: 'View platform settings and fee schedules (read-only)' },
  { key: 'admin:audit:read', scope: 'ADMIN', group: 'Compliance', description: 'View non-sensitive operational activity logs' },
  { key: 'superadmin:dashboard:read', scope: 'SUPERADMIN', group: 'Executive', description: 'Access full platform governance metrics and security posture' },
  { key: 'superadmin:admins:manage', scope: 'SUPERADMIN', group: 'Governance', description: 'Create, suspend, restore, and configure Admin accounts' },
  { key: 'superadmin:roles:manage', scope: 'SUPERADMIN', group: 'Governance', description: 'Assign roles and granular administrative permissions' },
  { key: 'superadmin:settings:manage', scope: 'SUPERADMIN', group: 'Governance', description: 'Modify platform rules, units, quality grades, and fee rules' },
  { key: 'superadmin:financials:read', scope: 'SUPERADMIN', group: 'Treasury', description: 'Inspect revenue, settlements, payouts, and refunds' },
  { key: 'superadmin:financials:adjust', scope: 'SUPERADMIN', group: 'Treasury', description: 'Process withdrawals and auditable financial adjustments' },
  { key: 'superadmin:audit:read', scope: 'SUPERADMIN', group: 'Security', description: 'Inspect full immutable audit trail across all actors' },
  { key: 'superadmin:security:manage', scope: 'SUPERADMIN', group: 'Security', description: 'Monitor security alerts and revoke user sessions' },
  { key: 'superadmin:system:monitor', scope: 'SUPERADMIN', group: 'System', description: 'View backend health, queue errors, and backup snapshots' },
];

/**
 * Sanitizes stored JSON permissions for an ordinary ADMIN account.
 * Ordinary admins can never hold `superadmin:*` permissions, even if the JSON payload is tampered with.
 */
export function sanitizeAdminPermissionOverrides(raw: unknown): AdminPermission[] | null {
  if (raw === null || raw === undefined) {
    return null;
  }

  let candidateList: string[] = [];

  if (Array.isArray(raw)) {
    candidateList = raw.filter((item): item is string => typeof item === 'string');
  } else if (typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    if (Array.isArray(obj.permissions)) {
      candidateList = obj.permissions.filter((item): item is string => typeof item === 'string');
    } else if (Array.isArray(obj.granted)) {
      const denied = new Set(
        Array.isArray(obj.denied)
          ? obj.denied.filter((item): item is string => typeof item === 'string')
          : []
      );
      candidateList = obj.granted.filter(
        (item): item is string => typeof item === 'string' && !denied.has(item)
      );
    } else {
      candidateList = Object.entries(obj)
        .filter(([, allowed]) => allowed === true)
        .map(([perm]) => perm);
    }
  }

  const valid = new Set<AdminPermission>();
  for (const item of candidateList) {
    if (ADMIN_PERMISSION_SET.has(item)) {
      valid.add(item as AdminPermission);
    }
  }
  return Array.from(valid);
}

export function getEffectivePermissions(role: string, adminPermissions?: unknown): string[] {
  const normalizedRole = String(role || '').toUpperCase();
  if (normalizedRole === 'SUPERADMIN') {
    return [...ROLE_PERMISSION_MATRIX.SUPERADMIN];
  }
  if (normalizedRole === 'ADMIN') {
    const custom = sanitizeAdminPermissionOverrides(adminPermissions);
    if (custom === null) {
      return [...ADMIN_PERMISSIONS];
    }
    return custom;
  }
  if (normalizedRole in ROLE_PERMISSION_MATRIX) {
    return [...ROLE_PERMISSION_MATRIX[normalizedRole as keyof typeof ROLE_PERMISSION_MATRIX]];
  }
  return [];
}

export function hasPermission(
  role: string,
  adminPermissions: unknown,
  requiredPermission: string
): boolean {
  const normalizedRole = String(role || '').toUpperCase();
  if (normalizedRole === 'SUPERADMIN') {
    return true;
  }
  if (normalizedRole === 'ADMIN') {
    if (SUPERADMIN_PERMISSION_SET.has(requiredPermission)) {
      return false;
    }
    const effective = getEffectivePermissions(normalizedRole, adminPermissions);
    return effective.includes(requiredPermission);
  }
  return getEffectivePermissions(normalizedRole).includes(requiredPermission);
}
