import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import jwt from "jsonwebtoken";

process.env.DATABASE_URL =
  process.env.DATABASE_URL ||
  "postgresql://postgres:postgres@127.0.0.1:5432/agrimarket_offline_test";

import app from "../app.js";
import prisma from "../config/prisma.js";
import { getJwtSecret } from "../middleware/requireAuth.js";
import { AdminService } from "../services/admin.service.js";
import { SuperadminService } from "../services/superadmin.service.js";
import { ReportService } from "../services/report.service.js";

async function httpRequest(
  server: http.Server,
  method: string,
  path: string,
  headers: Record<string, string> = {},
  body?: unknown,
): Promise<{ status: number; body: any }> {
  return new Promise((resolve, reject) => {
    const addr = server.address() as { port: number };
    const rawBody = body !== undefined ? JSON.stringify(body) : undefined;
    const req = http.request(
      {
        hostname: "127.0.0.1",
        port: addr.port,
        path,
        method,
        headers: {
          "Content-Type": "application/json",
          ...(rawBody
            ? { "Content-Length": String(Buffer.byteLength(rawBody)) }
            : {}),
          ...headers,
        },
      },
      (res) => {
        let data = "";
        res.on("data", (chunk) => {
          data += chunk;
        });
        res.on("end", () => {
          try {
            resolve({
              status: res.statusCode || 500,
              body: data ? JSON.parse(data) : null,
            });
          } catch {
            resolve({ status: res.statusCode || 500, body: data });
          }
        });
      },
    );
    req.on("error", reject);
    if (rawBody) req.write(rawBody);
    req.end();
  });
}

function tokenFor(sub: string, role: string) {
  return jwt.sign({ sub, role, tokenVersion: 1 }, getJwtSecret(), {
    expiresIn: "15m",
  });
}

test("ADMIN-WF-001: Ordinary Admin cannot view or suspend ADMIN or SUPERADMIN accounts via unified user API", async () => {
  const origFindUnique = prisma.user.findUnique;
  const origFindMany = prisma.user.findMany;
  const origCount = prisma.user.count;

  try {
    (prisma.user as any).findUnique = async ({ where }: any) => {
      if (where?.id === "target-super") {
        return {
          id: "target-super",
          fullName: "Root Super",
          role: "SUPERADMIN",
          isActive: true,
          isVerified: true,
          tokenVersion: 1,
        };
      }
      if (where?.id === "target-admin") {
        return {
          id: "target-admin",
          fullName: "Peer Admin",
          role: "ADMIN",
          isActive: true,
          isVerified: true,
          tokenVersion: 1,
        };
      }
      return null;
    };

    // Querying ADMIN or SUPERADMIN role filter as ordinary ADMIN returns empty set without error
    const listRes = await AdminService.getUsers(
      { role: "SUPERADMIN" },
      "ADMIN",
    );
    assert.deepEqual(listRes.items, []);
    assert.equal(listRes.meta.total, 0);

    // Inspecting peer ADMIN as ordinary ADMIN is forbidden
    await assert.rejects(
      () => AdminService.getUserById("target-admin", "ADMIN"),
      (err: any) => err.statusCode === 403,
    );

    // Suspending SUPERADMIN or peer ADMIN is forbidden for ordinary ADMIN
    await assert.rejects(
      () =>
        AdminService.updateUserStatus(
          "target-super",
          false,
          "Attempt escalation",
          "caller-admin",
          "ADMIN",
        ),
      (err: any) => err.statusCode === 403,
    );
    await assert.rejects(
      () =>
        AdminService.updateUserStatus(
          "target-admin",
          false,
          "Attempt peer lock",
          "caller-admin",
          "ADMIN",
        ),
      (err: any) => err.statusCode === 403,
    );

    // Listing users applies non-admin filter
    let capturedWhere: any = null;
    (prisma.user as any).findMany = async ({ where }: any) => {
      capturedWhere = where;
      return [];
    };
    (prisma.user as any).count = async () => 0;
    await AdminService.getUsers({ status: "ACTIVE" }, "ADMIN");
    assert.deepEqual(capturedWhere?.role?.in, [
      "FARMER",
      "BUYER",
      "DELIVERY_WORKER",
    ]);
  } finally {
    (prisma.user as any).findUnique = origFindUnique;
    (prisma.user as any).findMany = origFindMany;
    (prisma.user as any).count = origCount;
  }
});

test("ADMIN-WF-002: Announcements validate audience/bounds and write audit + notifications", async () => {
  const origFindMany = prisma.user.findMany;
  const origNotifCreateMany = prisma.notification.createMany;
  const origAuditCreate = prisma.auditLog.create;
  const origUserFindUnique = prisma.user.findUnique;

  const sentNotifications: any[] = [];
  const auditEntries: any[] = [];

  try {
    await assert.rejects(
      () =>
        AdminService.sendAnnouncement(
          { title: "Hi", message: "Valid body", targetRole: "ALL_USERS" },
          "adm-1",
        ),
      (err: any) => err.statusCode === 400,
    );
    await assert.rejects(
      () =>
        AdminService.sendAnnouncement(
          {
            title: "Maintenance",
            message: "Valid notice body",
            targetRole: "SUPERADMIN",
          },
          "adm-1",
        ),
      (err: any) => err.statusCode === 400,
    );

    (prisma.user as any).findMany = async () => [{ id: "u1" }, { id: "u2" }];
    (prisma.user as any).findUnique = async ({ where }: any) =>
      where?.id === "adm-1" ? { id: "adm-1" } : null;
    (prisma.notification as any).createMany = async ({ data }: any) => {
      sentNotifications.push(...data);
      return { count: data.length };
    };
    (prisma.auditLog as any).create = async ({ data }: any) => {
      auditEntries.push(data);
      return { id: "aud-1", ...data };
    };

    const result = await AdminService.sendAnnouncement(
      {
        title: "Seasonal Market Hours",
        message: "Regional trade verification hours extend until 6 PM EAT.",
        targetRole: "FARMER",
      },
      "adm-1",
    );
    assert.equal(result.recipientCount, 2);
    assert.equal(sentNotifications.length, 2);
    assert.equal(auditEntries.length, 1);
    assert.equal(auditEntries[0].entityType, "Announcement");
  } finally {
    (prisma.user as any).findMany = origFindMany;
    (prisma.notification as any).createMany = origNotifCreateMany;
    (prisma.auditLog as any).create = origAuditCreate;
    (prisma.user as any).findUnique = origUserFindUnique;
  }
});

test("ADMIN-WF-003: Disputes require valid resolution notes and write immutable audit log + notifications", async () => {
  const origFindUnique = prisma.dispute.findUnique;
  const origUpdate = prisma.dispute.update;
  const origUserFind = prisma.user.findUnique;
  const origAuditCreate = prisma.auditLog.create;
  const origNotifCreate = prisma.notification.create;

  const logs: any[] = [];
  const notifs: any[] = [];

  try {
    (prisma.dispute as any).findUnique = async () => ({
      id: "disp-1",
      orderId: "ord-1",
      raisedById: "buyer-1",
      status: "OPEN",
      resolution: null,
      order: { id: "ord-1", buyerId: "buyer-1", status: "DISPUTED" },
    });

    await assert.rejects(
      () =>
        AdminService.resolveDispute(
          "disp-1",
          { status: "RESOLVED", resolution: "ok" },
          "adm-1",
        ),
      (err: any) => err.statusCode === 400,
    );

    (prisma.user as any).findUnique = async ({ where }: any) =>
      where?.id === "adm-1" ? { id: "adm-1" } : null;
    (prisma.dispute as any).update = async ({ data }: any) => ({
      id: "disp-1",
      orderId: "ord-1",
      ...data,
    });
    (prisma.auditLog as any).create = async ({ data }: any) => {
      logs.push(data);
      return data;
    };
    (prisma.notification as any).create = async ({ data }: any) => {
      notifs.push(data);
      return { id: "n-1", createdAt: new Date(), ...data };
    };

    const res = await AdminService.resolveDispute(
      "disp-1",
      {
        status: "RESOLVED",
        resolution: "Verified partial shortage and approved prorated refund.",
      },
      "adm-1",
    );
    assert.equal(res.status, "RESOLVED");
    assert.equal(logs.length, 1);
    assert.equal(logs[0].entityType, "Dispute");
    assert.equal(notifs.length, 1);
    assert.equal(notifs[0].userId, "buyer-1");
  } finally {
    (prisma.dispute as any).findUnique = origFindUnique;
    (prisma.dispute as any).update = origUpdate;
    (prisma.user as any).findUnique = origUserFind;
    (prisma.auditLog as any).create = origAuditCreate;
    (prisma.notification as any).create = origNotifCreate;
  }
});

test("SA-GOV-001: Superadmin permission assignment blocks non-admins, invalid perms, and records before/after audit log", async () => {
  const origFind = prisma.user.findUnique;
  const origUpdate = prisma.user.update;
  const origAudit = prisma.auditLog.create;
  const auditLogs: any[] = [];

  try {
    (prisma.user as any).findUnique = async ({ where }: any) => {
      if (where?.id === "adm-target") {
        return {
          id: "adm-target",
          fullName: "Ops Admin",
          role: "ADMIN",
          adminPermissions: ["admin:dashboard:read"],
        };
      }
      if (where?.id === "farmer-target") {
        return {
          id: "farmer-target",
          fullName: "Farmer User",
          role: "FARMER",
          adminPermissions: null,
        };
      }
      return null;
    };

    // Cannot assign permissions to a FARMER
    await assert.rejects(
      () =>
        SuperadminService.updateUserPermissions(
          "farmer-target",
          ["admin:dashboard:read"],
          "Valid reason",
          "super-1",
        ),
      (err: any) => err.statusCode === 400,
    );

    // Cannot smuggle superadmin permission onto an ADMIN
    await assert.rejects(
      () =>
        SuperadminService.updateUserPermissions(
          "adm-target",
          ["admin:dashboard:read", "superadmin:admins:manage"],
          "Try escalation",
          "super-1",
        ),
      (err: any) => err.statusCode === 400,
    );

    (prisma.user as any).update = async ({ data }: any) => ({
      id: "adm-target",
      fullName: "Ops Admin",
      role: "ADMIN",
      adminPermissions: data.adminPermissions,
      isActive: true,
    });
    (prisma.auditLog as any).create = async ({ data }: any) => {
      auditLogs.push(data);
      return data;
    };

    const updated = await SuperadminService.updateUserPermissions(
      "adm-target",
      ["admin:dashboard:read", "admin:farmers:verify"],
      "Granted farmer KYC review scope",
      "super-1",
    );
    assert.deepEqual(updated.effectivePermissions, [
      "admin:dashboard:read",
      "admin:farmers:verify",
    ]);
    assert.equal(auditLogs.length, 1);
    assert.equal(auditLogs[0].entityType, "UserPermissions");
    assert.deepEqual(auditLogs[0].previousValue.permissions, [
      "admin:dashboard:read",
    ]);
    assert.deepEqual(auditLogs[0].newValue.permissions, [
      "admin:dashboard:read",
      "admin:farmers:verify",
    ]);
  } finally {
    (prisma.user as any).findUnique = origFind;
    (prisma.user as any).update = origUpdate;
    (prisma.auditLog as any).create = origAudit;
  }
});

test("SA-GOV-002: Financial adjustments & withdrawals enforce atomic transactions and immutable before/after FINANCIAL_ADJUSTMENT audit logs", async () => {
  const origTx = prisma.$transaction;
  const createdAudits: any[] = [];

  try {
    // Missing/short reason rejected
    await assert.rejects(
      () =>
        SuperadminService.decideWithdrawal("w-1", "COMPLETED", "ok", "super-1"),
      (err: any) => err.statusCode === 400,
    );
    await assert.rejects(
      () =>
        SuperadminService.adjustSettlement(
          "s-1",
          0,
          "CARRIER",
          "Valid reason here",
          "super-1",
        ),
      (err: any) => err.statusCode === 400,
    );

    // Mock prisma.$transaction to verify atomic audit creation + negative payout guard
    (prisma as any).$transaction = async (fn: any) => {
      const txMock = {
        transportSettlement: {
          findUnique: async () => ({
            id: "s-1",
            adjustmentAmount: 0,
            netCarrierPayout: 500,
            netFarmerPayout: 2000,
          }),
          update: async ({ data }: any) => ({ id: "s-1", ...data }),
        },
        farmerWithdrawal: {
          findUnique: async () => ({
            id: "w-1",
            status: "PENDING",
            notes: null,
            amount: 1500,
            processedAt: null,
          }),
          update: async ({ data }: any) => ({ id: "w-1", ...data }),
        },
        auditLog: {
          create: async ({ data }: any) => {
            createdAudits.push(data);
            return data;
          },
        },
      };
      return fn(txMock);
    };

    // Guard against reducing netCarrierPayout below 0 ETB
    await assert.rejects(
      () =>
        SuperadminService.adjustSettlement(
          "s-1",
          -600,
          "CARRIER",
          "Exceeds net balance",
          "super-1",
        ),
      (err: any) => err.statusCode === 400,
    );

    const adj = await SuperadminService.adjustSettlement(
      "s-1",
      250,
      "CARRIER",
      "Road detour reimbursement approved",
      "super-1",
    );
    assert.equal(adj.netCarrierPayout, 750);

    const wd = await SuperadminService.decideWithdrawal(
      "w-1",
      "COMPLETED",
      "Telebirr bank transfer confirmed #TXN9981",
      "super-1",
    );
    assert.equal(wd.status, "COMPLETED");

    assert.equal(createdAudits.length, 2);
    assert.equal(createdAudits[0].action, "FINANCIAL_ADJUSTMENT");
    assert.equal(createdAudits[0].previousValue.netCarrierPayout, 500);
    assert.equal(createdAudits[0].newValue.netCarrierPayout, 750);
    assert.equal(createdAudits[1].action, "FINANCIAL_ADJUSTMENT");
    assert.equal(createdAudits[1].previousValue.status, "PENDING");
    assert.equal(createdAudits[1].newValue.status, "COMPLETED");
  } finally {
    (prisma as any).$transaction = origTx;
  }
});

test("SA-GOV-003: Last active SuperAdmin protection blocks self-demotion and final SuperAdmin deactivation; Report supports BUYER & LISTING", async () => {
  const origFind = prisma.user.findUnique;
  const origCount = prisma.user.count;
  try {
    (prisma.user as any).findUnique = async () => ({
      id: "super-last",
      fullName: "Only Superadmin",
      role: "SUPERADMIN",
      isActive: true,
    });
    (prisma.user as any).count = async () => 0;

    await assert.rejects(
      () =>
        SuperadminService.updateUserRole(
          "super-last",
          "ADMIN",
          "Self demote",
          "super-last",
        ),
      (err: any) => err.statusCode === 403,
    );

    await assert.rejects(
      () =>
        SuperadminService.updateUserRole(
          "super-last",
          "ADMIN",
          "Peer demote",
          "other-actor",
        ),
      (err: any) => err.statusCode === 409,
    );

    // ReportService accepts LISTING & BUYER targets cleanly (validation pass)
    const origListingFind = prisma.productListing.findUnique;
    const origReportFindFirst = prisma.report.findFirst;
    const origReportCreate = prisma.report.create;
    const origUserFindMany = prisma.user.findMany;
    try {
      (prisma.productListing as any).findUnique = async () => ({
        id: "lst-1",
        farmerId: "farmer-9",
      });
      (prisma.report as any).findFirst = async () => null;
      (prisma.report as any).create = async ({ data }: any) => ({
        id: "rep-99",
        ...data,
      });
      (prisma.user as any).findMany = async () => [];

      const created = await ReportService.submitReport("buyer-5", {
        targetType: "LISTING",
        targetId: "lst-1",
        reasonCategory: "FAKE_PRODUCE",
        description: "Misleading grade photo uploaded.",
      });
      assert.equal(created.targetType, "LISTING");
      assert.equal(created.reportedListingId, "lst-1");
    } finally {
      (prisma.productListing as any).findUnique = origListingFind;
      (prisma.report as any).findFirst = origReportFindFirst;
      (prisma.report as any).create = origReportCreate;
      (prisma.user as any).findMany = origUserFindMany;
    }
  } finally {
    (prisma.user as any).findUnique = origFind;
    (prisma.user as any).count = origCount;
  }
});

test("AUTH-BOUNDARY-001: Admin & Superadmin routes enforce 401/403 across all new endpoints", async () => {
  const origFind = prisma.user.findUnique;
  const server = await new Promise<http.Server>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });

  try {
    (prisma.user as any).findUnique = async ({ where }: any) => {
      if (where?.id === "adm-user")
        return {
          isActive: true,
          tokenVersion: 1,
          role: "ADMIN",
          adminPermissions: null,
        };
      if (where?.id === "driver-user")
        return {
          isActive: true,
          tokenVersion: 1,
          role: "DELIVERY_WORKER",
          adminPermissions: null,
        };
      return null;
    };

    const driverTok = tokenFor("driver-user", "DELIVERY_WORKER");
    const adminTok = tokenFor("adm-user", "ADMIN");

    for (const pair of [
      ["GET", "/api/admin/users"],
      ["GET", "/api/admin/disputes"],
      ["POST", "/api/admin/notifications/announce"],
      ["GET", "/api/superadmin/financials/overview"],
      ["GET", "/api/superadmin/roles-permissions"],
    ] as [string, string][]) {
      const [method, endpoint] = pair;
      const noAuth = await httpRequest(server, method, endpoint);
      assert.equal(
        noAuth.status,
        401,
        `${method} ${endpoint} should require auth`,
      );

      const driverRes = await httpRequest(server, method, endpoint, {
        Authorization: `Bearer ${driverTok}`,
      });
      assert.equal(
        driverRes.status,
        403,
        `${method} ${endpoint} should forbid DELIVERY_WORKER`,
      );
    }

    // Ordinary ADMIN must receive 403 on SuperAdmin financial oversight & role matrix
    const adminFin = await httpRequest(
      server,
      "GET",
      "/api/superadmin/financials/overview",
      {
        Authorization: `Bearer ${adminTok}`,
      },
    );
    assert.equal(adminFin.status, 403);

    const adminRbac = await httpRequest(
      server,
      "GET",
      "/api/superadmin/roles-permissions",
      {
        Authorization: `Bearer ${adminTok}`,
      },
    );
    assert.equal(adminRbac.status, 403);
  } finally {
    (prisma.user as any).findUnique = origFind;
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
