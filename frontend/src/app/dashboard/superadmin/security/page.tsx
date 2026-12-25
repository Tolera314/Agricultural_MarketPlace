'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { superadminApi, type AdminUser } from '@/lib/superadminApi';

interface SecurityPosture {
  status: string;
  superadminCount: number;
  adminCount: number;
  activeSessionsCount: number;
  failedAuthEvents24h?: number;
  logins24h?: number;
  otpLockedAccountsCount?: number;
  suspendedUsersCount?: number;
  maintenanceMode?: boolean;
  rateLimiterActive: boolean;
  jwtRotationEnforced?: boolean;
}

interface SecurityData {
  posture: SecurityPosture;
  policies: any;
  limits: any;
  recentSecurityEvents: any[];
}

function StatusPill({ ok, label }: { ok: boolean; label: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${
        ok
          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
          : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
      }`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${ok ? 'bg-emerald-500' : 'bg-amber-500'}`} />
      {label}
    </span>
  );
}

function StatCard({
  icon,
  label,
  value,
  sublabel,
  color = '#059669',
}: {
  icon: string;
  label: string;
  value: string | number;
  sublabel?: string;
  color?: string;
}) {
  return (
    <div className="bg-white dark:bg-[#0A2218] rounded-xl border border-[#E3EAE5] dark:border-[#163D2F] p-5">
      <div className="flex items-center gap-3">
        <div
          className="w-10 h-10 rounded-xl flex items-center justify-center text-xl"
          style={{ background: `${color}15` }}
        >
          {icon}
        </div>
        <div>
          <p className="text-xs text-gray-500 dark:text-gray-400 font-medium">{label}</p>
          <p className="text-xl font-bold text-[#142E24] dark:text-[#E6F0EB]">{value}</p>
          {sublabel && <p className="text-[11px] text-gray-400 mt-0.5">{sublabel}</p>}
        </div>
      </div>
    </div>
  );
}

type CheckGetter = (p: SecurityPosture, d: SecurityData) => boolean;

const SECURITY_CHECKS: { id: string; label: string; description: string; icon: string; getValue: CheckGetter }[] = [
  {
    id: 'jwtRotation',
    label: 'JWT Session Rotation & Revocation',
    description: 'Refresh token families enforce reuse detection and server-side tokenVersion revocation.',
    icon: '🔑',
    getValue: (p) => Boolean(p.jwtRotationEnforced),
  },
  {
    id: 'rateLimit',
    label: 'Distributed / Memory Rate Limiting',
    description: 'API rate limiters protect authentication, OTP, payment, and admin endpoints.',
    icon: '⏱️',
    getValue: (p) => Boolean(p.rateLimiterActive),
  },
  {
    id: 'superadminProtection',
    label: 'Active SuperAdmin Governance Quorum',
    description: 'At least one active SUPERADMIN exists and the last active SuperAdmin cannot be demoted or locked.',
    icon: '🛡️',
    getValue: (p) => p.superadminCount >= 1,
  },
  {
    id: 'farmerKyc',
    label: 'Farmer Verification Policy Active',
    description: 'Requires administrator KYC verification before farmer listings go live.',
    icon: '🌾',
    getValue: (_p, d) => Boolean(d.policies?.requireFarmerVerification),
  },
  {
    id: 'driverKyc',
    label: 'Courier Compliance Inspection Active',
    description: 'Requires license and vehicle verification before courier dispatch eligibility.',
    icon: '🚚',
    getValue: (_p, d) => Boolean(d.policies?.requireDriverInspection),
  },
  {
    id: 'authAlertVolume',
    label: 'Failed Auth Burst Threshold Healthy (<20 / 24h)',
    description: 'Monitors failed logins, token reuse events, and credential lockouts over the past 24 hours.',
    icon: '🚨',
    getValue: (p) => (p.failedAuthEvents24h ?? 0) < 20,
  },
  {
    id: 'otpLockouts',
    label: 'OTP Brute-Force Lockouts Nominal (<5 locked)',
    description: 'Monitors accounts currently locked out from excessive failed OTP attempts.',
    icon: '🔐',
    getValue: (p) => (p.otpLockedAccountsCount ?? 0) < 5,
  },
  {
    id: 'normalOps',
    label: 'Standard Marketplace Availability (No Maintenance Lock)',
    description: 'Confirms platform is not currently restricted in maintenance mode.',
    icon: '🌐',
    getValue: (p) => !p.maintenanceMode,
  },
];

function formatEventTs(ts: string) {
  const d = new Date(ts);
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const EVENT_ACTION_COLORS: Record<string, string> = {
  ADMIN_OVERRIDE: 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300',
  PRICE_CHANGE: 'bg-orange-100 text-orange-800 dark:bg-orange-950/60 dark:text-orange-300',
  STATUS_CHANGE: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
  DELETE: 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300',
  SECURITY_EVENT: 'bg-rose-200 text-rose-900 dark:bg-rose-950/80 dark:text-rose-200',
  FINANCIAL_ADJUSTMENT: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300',
};

function RevokeSessionModal({ onClose }: { onClose: () => void }) {
  const [userId, setUserId] = useState('');
  const [reason, setReason] = useState('');
  const [recentUsers, setRecentUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    superadminApi
      .getUsers({ limit: 30, status: 'ACTIVE' })
      .then((res) => setRecentUsers(res.users || []))
      .catch(() => {});
  }, []);

  const handleRevoke = async () => {
    if (!userId.trim()) return;
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const res = await superadminApi.revokeSessions(
        userId.trim(),
        reason.trim() || 'Superadmin security session revocation'
      );
      setResult((res as any)?.message ?? 'Sessions revoked successfully.');
    } catch (e: any) {
      setError(e?.message ?? 'Failed to revoke sessions');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl shadow-2xl w-full max-w-md"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between p-6 border-b border-gray-100 dark:border-[#163D2F]">
          <h2 className="text-lg font-bold text-[#142E24] dark:text-[#E6F0EB]">Revoke User Sessions</h2>
          <button
            onClick={onClose}
            className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-gray-100 dark:hover:bg-[#0E261D] text-gray-500 cursor-pointer"
          >
            ✕
          </button>
        </div>
        <div className="p-6 space-y-4">
          <p className="text-xs text-gray-600 dark:text-gray-300">
            Select an active account or enter a User ID. All active refresh tokens are invalidated and JWT tokenVersion is incremented immediately.
          </p>
          {recentUsers.length > 0 && (
            <div>
              <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">
                Quick Select Account
              </label>
              <select
                value={userId}
                onChange={(e) => setUserId(e.target.value)}
                className="w-full px-3 py-2 border border-gray-200 dark:border-[#163D2F] bg-[#F4F7F5] dark:bg-[#0E261D] rounded-lg text-xs"
              >
                <option value="">Choose a user or enter ID below...</option>
                {recentUsers.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.fullName} ({u.role}) — {u.phone || u.email || u.id.slice(0, 8)}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">User ID</label>
            <input
              type="text"
              value={userId}
              onChange={(e) => setUserId(e.target.value)}
              placeholder="Enter UUID..."
              className="w-full px-3 py-2 border border-gray-200 dark:border-[#163D2F] bg-[#F4F7F5] dark:bg-[#0E261D] rounded-lg text-xs font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">
              Security Reason
            </label>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g., Suspected credential compromise"
              className="w-full px-3 py-2 border border-gray-200 dark:border-[#163D2F] bg-[#F4F7F5] dark:bg-[#0E261D] rounded-lg text-xs"
            />
          </div>
          {result && (
            <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-xs">
              ✅ {result}
            </div>
          )}
          {error && (
            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-xs">
              ⚠️ {error}
            </div>
          )}
        </div>
        <div className="px-6 pb-6 flex gap-3 justify-end">
          <button
            onClick={onClose}
            className="px-4 py-2 border border-gray-200 dark:border-[#163D2F] text-gray-600 dark:text-gray-300 rounded-lg text-xs font-medium cursor-pointer"
          >
            Cancel
          </button>
          <button
            onClick={handleRevoke}
            disabled={loading || !userId.trim()}
            className="px-4 py-2 bg-red-600 text-white rounded-lg text-xs font-medium hover:bg-red-700 disabled:opacity-40 cursor-pointer"
          >
            {loading ? 'Revoking…' : 'Revoke Sessions'}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function SecurityPage() {
  const [data, setData] = useState<SecurityData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showRevokeModal, setShowRevokeModal] = useState(false);

  const loadOverview = () => {
    setLoading(true);
    superadminApi
      .getSecurityOverview()
      .then((res) => setData((res as unknown as SecurityData) ?? null))
      .catch((e) => setError(e?.message ?? 'Failed to load security overview'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadOverview();
  }, []);

  const posture = data?.posture;
  const recentSecurityEvents: any[] = data?.recentSecurityEvents ?? [];

  const passedChecks = posture ? SECURITY_CHECKS.filter((c) => c.getValue(posture, data!)).length : 0;
  const overallHealthColor =
    passedChecks === SECURITY_CHECKS.length ? '#059669' : passedChecks >= 6 ? '#d97706' : '#dc2626';
  const overallHealthLabel = posture?.status || 'UNKNOWN';

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <div className="flex items-start justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#142E24] dark:text-[#E6F0EB]">Security & Session Oversight</h1>
          <p className="text-gray-500 dark:text-gray-400 text-sm mt-1">
            Live authentication telemetry, RBAC posture, and global session revocation controls
          </p>
        </div>
        <button
          onClick={() => setShowRevokeModal(true)}
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-xs font-semibold hover:bg-red-100 cursor-pointer"
        >
          🔓 Revoke User Sessions
        </button>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-sm">
          ⚠️ {error}
        </div>
      )}

      {posture && !loading && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard
            icon="🛡️"
            label="Security Posture"
            value={overallHealthLabel}
            sublabel={`${passedChecks}/${SECURITY_CHECKS.length} policy checks passed`}
            color={overallHealthColor}
          />
          <StatCard
            icon="🚨"
            label="Auth & Security Alerts (24h)"
            value={posture.failedAuthEvents24h ?? 0}
            sublabel={`${posture.logins24h ?? 0} successful logins (24h)`}
            color="#dc2626"
          />
          <StatCard
            icon="🔐"
            label="Active Admins / OTP Lockouts"
            value={`${posture.superadminCount + posture.adminCount} / ${posture.otpLockedAccountsCount ?? 0}`}
            sublabel={`${posture.superadminCount} SuperAdmin · ${posture.adminCount} Admin`}
            color="#0284c7"
          />
          <StatCard
            icon="🔄"
            label="Active Refresh Sessions"
            value={posture.activeSessionsCount}
            sublabel={`${posture.suspendedUsersCount ?? 0} suspended user(s)`}
            color="#0891b2"
          />
        </div>
      )}

      {/* Security Checklist */}
      <div className="bg-white dark:bg-[#0A2218] rounded-xl border border-[#E3EAE5] dark:border-[#163D2F] overflow-hidden">
        <div className="px-6 py-4 border-b border-gray-100 dark:border-[#163D2F] flex items-center justify-between">
          <h2 className="font-semibold text-[#142E24] dark:text-[#E6F0EB]">Runtime Policy & Telemetry Audit</h2>
          {posture && (
            <span
              className="text-xs font-bold px-3 py-1 rounded-full"
              style={{ background: `${overallHealthColor}15`, color: overallHealthColor }}
            >
              {passedChecks}/{SECURITY_CHECKS.length} Healthy
            </span>
          )}
        </div>
        <div className="divide-y divide-gray-50 dark:divide-[#143427]">
          {SECURITY_CHECKS.map((check) => {
            const active = posture ? check.getValue(posture, data!) : null;
            return (
              <div
                key={check.id}
                className="flex items-start gap-4 px-6 py-4 hover:bg-gray-50/50 dark:hover:bg-[#0E261D]/50 transition-colors"
              >
                <div className="text-2xl mt-0.5 flex-shrink-0">{check.icon}</div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-medium text-sm text-[#142E24] dark:text-[#E6F0EB]">{check.label}</span>
                    {loading ? (
                      <span className="inline-block w-16 h-5 bg-gray-200 animate-pulse rounded-full" />
                    ) : active !== null ? (
                      <StatusPill ok={active} label={active ? 'Verified' : 'Attention Needed'} />
                    ) : null}
                  </div>
                  <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 leading-relaxed">{check.description}</p>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Recent High-Risk Security Events */}
      <div className="bg-white dark:bg-[#0A2218] rounded-xl border border-[#E3EAE5] dark:border-[#163D2F] overflow-hidden">
        <div className="px-6 py-4 border-b border-gray-100 dark:border-[#163D2F] flex items-center justify-between">
          <h2 className="font-semibold text-[#142E24] dark:text-[#E6F0EB]">Recent Security & Privilege Events</h2>
          <Link href="/dashboard/superadmin/audit-logs" className="text-xs text-[#059669] font-medium hover:underline">
            View All Audit Logs →
          </Link>
        </div>

        {!loading && recentSecurityEvents.length === 0 ? (
          <div className="px-6 py-12 text-center text-gray-400">
            <p className="text-sm">No high-risk security events recorded in the last 7 days.</p>
          </div>
        ) : (
          <div className="divide-y divide-gray-50 dark:divide-[#143427]">
            {recentSecurityEvents.map((evt: any, idx: number) => (
              <div key={evt.id ?? idx} className="px-6 py-4 flex items-start gap-4">
                <div className="mt-0.5 flex-shrink-0">
                  <span
                    className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      EVENT_ACTION_COLORS[evt.action] ?? 'bg-gray-100 text-gray-700'
                    }`}
                  >
                    {evt.action}
                  </span>
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-medium text-[#142E24] dark:text-[#E6F0EB]">{evt.entityType}</span>
                    <span className="font-mono text-[11px] text-gray-400 truncate">{evt.entityId}</span>
                  </div>
                  <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                    {evt.actor ? `by ${evt.actor.fullName} · ${evt.actor.role}` : 'System'}
                    {evt.reason ? ` — ${evt.reason}` : ''}
                  </p>
                </div>
                <div className="text-[11px] text-gray-400 whitespace-nowrap flex-shrink-0">
                  {evt.occurredAt ? formatEventTs(evt.occurredAt) : '—'}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {showRevokeModal && <RevokeSessionModal onClose={() => setShowRevokeModal(false)} />}
    </div>
  );
}
