import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const FRONTEND_ROOT = path.resolve(process.cwd(), "src");

function readFrontend(relPath) {
  return fs.readFileSync(path.join(FRONTEND_ROOT, relPath), "utf8");
}

test("ADMIN-UI-001: Admin and SuperAdmin pages exist with no dead placeholder links or mock growth fallback", () => {
  const requiredPages = [
    "app/dashboard/admin/page.tsx",
    "app/dashboard/admin/users/page.tsx",
    "app/dashboard/admin/support/page.tsx",
    "app/dashboard/admin/farmers/page.tsx",
    "app/dashboard/admin/buyers/page.tsx",
    "app/dashboard/admin/workers/page.tsx",
    "app/dashboard/admin/products/page.tsx",
    "app/dashboard/admin/orders/page.tsx",
    "app/dashboard/admin/transactions/page.tsx",
    "app/dashboard/admin/reports/page.tsx",
    "app/dashboard/admin/moderation/page.tsx",
    "app/dashboard/admin/settings/page.tsx",
    "app/dashboard/superadmin/page.tsx",
    "app/dashboard/superadmin/users/page.tsx",
    "app/dashboard/superadmin/financials/page.tsx",
    "app/dashboard/superadmin/settings/page.tsx",
    "app/dashboard/superadmin/audit-logs/page.tsx",
    "app/dashboard/superadmin/security/page.tsx",
    "app/dashboard/superadmin/backup/page.tsx",
  ];

  for (const page of requiredPages) {
    assert.ok(
      fs.existsSync(path.join(FRONTEND_ROOT, page)),
      `Missing dashboard page: ${page}`,
    );
  }

  // PlatformGrowthChart must not contain hardcoded fallback timeseries (12, 22, 31, 43)
  const chartCode = readFrontend(
    "components/superadmin/PlatformGrowthChart.tsx",
  );
  assert.ok(
    !chartCode.includes("users: 12"),
    "PlatformGrowthChart must not contain fake fallback users: 12",
  );
  assert.ok(
    !chartCode.includes("orders: 36"),
    "PlatformGrowthChart must not contain fake fallback orders: 36",
  );

  // AdminDashboardPage must not display hardcoded "Unavailable" trend placeholder
  const adminDash = readFrontend("app/dashboard/admin/page.tsx");
  assert.ok(
    !adminDash.includes("'Unavailable'"),
    'Admin dashboard must not fall back to literal "Unavailable" trends',
  );

  // AdminSettingsPage must guard fee mutations behind isSuperAdmin check
  const adminSettings = readFrontend("app/dashboard/admin/settings/page.tsx");
  assert.ok(
    adminSettings.includes("user?.role === 'SUPERADMIN'"),
    "Admin settings must hide pricing edits from non-SuperAdmin",
  );
});

test("ADMIN-UI-002: AdminHeader integrates real notifications drawer & announcements and AdminSidebar links support hub", () => {
  const headerCode = readFrontend("components/admin/AdminHeader.tsx");
  assert.ok(headerCode.includes("adminApi.getNotifications"));
  assert.ok(headerCode.includes("adminApi.sendAnnouncement"));

  const sidebarCode = readFrontend("components/admin/AdminSidebar.tsx");
  assert.ok(sidebarCode.includes("/dashboard/admin/users"));
  assert.ok(sidebarCode.includes("/dashboard/admin/support"));

  const superSidebar = readFrontend(
    "components/superadmin/SuperadminSidebar.tsx",
  );
  assert.ok(superSidebar.includes("/dashboard/superadmin/financials"));
});
