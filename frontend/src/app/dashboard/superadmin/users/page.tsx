'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  Users,
  Search,
  Filter,
  UserPlus,
  ShieldAlert,
  ShieldCheck,
  CheckCircle2,
  XCircle,
  RefreshCw,
  LogOut,
  ChevronLeft,
  ChevronRight,
  X,
  AlertCircle,
  Clock,
  FileText,
  ExternalLink,
  Sprout,
  Truck,
  KeyRound,
  Activity,
  Copy,
} from 'lucide-react';
import { superadminApi, AdminUser } from '@/lib/superadminApi';
import { openProtectedDocument } from '@/lib/documentAccess';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { ActionDialogModal } from '@/components/ui/ActionDialogModal';
import { UrlSearchParamSync } from '@/components/ui/UrlSearchParamSync';

export default function SuperadminUsersPage() {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [verificationFilter, setVerificationFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);

  // Verification Dossier Modal
  const [inspectUser, setInspectUser] = useState<AdminUser | null>(null);
  const [decisionNote, setDecisionNote] = useState('');
  const [updatingVerification, setUpdatingVerification] = useState(false);
  const [revokeDialogUserId, setRevokeDialogUserId] = useState<string | null>(null);
  const [revokingSessions, setRevokingSessions] = useState(false);

  const [openingDoc, setOpeningDoc] = useState<string | null>(null);

  const handleOpenDocument = async (url: string | null | undefined, label: string) => {
    if (!url) return;
    setOpeningDoc(label);
    try {
      await openProtectedDocument(url);
    } catch (err: any) {
      setActionMessage({
        type: 'error',
        text: err?.message || 'Unable to open the verification document.',
      });
    } finally {
      setOpeningDoc(null);
    }
  };

  const handleVerify = async (status: 'VERIFIED' | 'REJECTED') => {
    if (!inspectUser) return;
    const isFarmer = inspectUser.role === 'FARMER' || !!inspectUser.farmerProfile;
    const isWorker = inspectUser.role === 'DELIVERY_WORKER' || !!inspectUser.deliveryProfile;
    const profileId = isFarmer
      ? inspectUser.farmerProfile?.id || inspectUser.id
      : isWorker
      ? inspectUser.deliveryProfile?.id || inspectUser.id
      : inspectUser.id;

    if (!profileId) {
      setActionMessage({ type: 'error', text: 'Account identifier could not be resolved.' });
      return;
    }

    setUpdatingVerification(true);
    try {
      if (isFarmer) {
        await superadminApi.verifyFarmer(
          profileId,
          status,
          decisionNote || (status === 'VERIFIED' ? 'Verified by Superadmin' : 'Documents rejected')
        );
      } else {
        await superadminApi.verifyWorker(
          profileId,
          status,
          decisionNote || (status === 'VERIFIED' ? 'Fleet compliance approved' : 'Application rejected')
        );
      }

      setActionMessage({
        type: 'success',
        text: `Account verification status successfully updated to ${status}.`,
      });
      setInspectUser(null);
      setDecisionNote('');
      loadUsers();
    } catch (err: any) {
      setActionMessage({ type: 'error', text: err?.message || 'Failed to update verification status.' });
    } finally {
      setUpdatingVerification(false);
    }
  };

  // Modals
  const [activeTab, setActiveTab] = useState<'users' | 'roles'>('users');
  const [rolesData, setRolesData] = useState<{
    roles: Array<{ role: string; userCount: number; permissions: string[] }>;
    catalog: Array<{ key: string; scope: string; group: string; description: string }>;
  } | null>(null);
  const [showProvisionModal, setShowProvisionModal] = useState(false);
  const [provisionForm, setProvisionForm] = useState({
    fullName: '',
    phone: '',
    email: '',
    role: 'ADMIN' as 'ADMIN' | 'SUPERADMIN',
    password: '',
  });
  const [provisionError, setProvisionError] = useState<string | null>(null);
  const [provisionLoading, setProvisionLoading] = useState(false);
  const [provisionedTempPass, setProvisionedTempPass] = useState<{ fullName: string; phone: string; temporaryPassword: string } | null>(null);

  // Admin Permissions Modal
  const [permModalUser, setPermModalUser] = useState<AdminUser | null>(null);
  const [selectedPerms, setSelectedPerms] = useState<string[]>([]);
  const [permReason, setPermReason] = useState('');

  // Activity Log Modal
  const [activityModal, setActivityModal] = useState<{ user: any; logs: any[] } | null>(null);
  const [activityLoading, setActivityLoading] = useState(false);

  // Status Change Modal
  const [statusModalUser, setStatusModalUser] = useState<AdminUser | null>(null);
  const [statusReason, setStatusReason] = useState('');
  const [actionLoading, setActionLoading] = useState(false);
  const [actionMessage, setActionMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Role Change Modal
  const [roleModalUser, setRoleModalUser] = useState<AdminUser | null>(null);
  const [targetRole, setTargetRole] = useState<string>('ADMIN');
  const [roleReason, setRoleReason] = useState('');

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [res, rbac] = await Promise.all([
        superadminApi.getUsers({
          search: search || undefined,
          role: roleFilter,
          status: statusFilter,
          verificationStatus: verificationFilter !== 'ALL' ? verificationFilter : undefined,
          page,
          limit: 15,
        }),
        rolesData ? Promise.resolve(rolesData) : superadminApi.getRolesAndPermissions().catch(() => null),
      ]);
      setUsers(res.users);
      setTotalPages(res.pagination.totalPages);
      setTotalCount(res.pagination.total);
      if (rbac) setRolesData(rbac);
    } catch (err: any) {
      console.error('Failed to load users:', err);
      setError(err?.message || 'Failed to load user accounts.');
    } finally {
      setLoading(false);
    }
  }, [search, roleFilter, statusFilter, verificationFilter, page, rolesData]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const handleProvisionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setProvisionLoading(true);
    setProvisionError(null);
    try {
      const created = await superadminApi.provisionAdmin(provisionForm);
      setShowProvisionModal(false);
      setProvisionForm({ fullName: '', phone: '', email: '', role: 'ADMIN', password: '' });
      if (created.temporaryPassword) {
        setProvisionedTempPass({
          fullName: created.fullName,
          phone: created.phone,
          temporaryPassword: created.temporaryPassword,
        });
      }
      setActionMessage({ type: 'success', text: `Administrator ${created.fullName} provisioned successfully.` });
      loadUsers();
    } catch (err: any) {
      setProvisionError(err?.message || 'Failed to provision user.');
    } finally {
      setProvisionLoading(false);
    }
  };

  const openPermissionsModal = async (u: AdminUser) => {
    let rbac = rolesData;
    if (!rbac) {
      rbac = await superadminApi.getRolesAndPermissions().catch(() => null);
      if (rbac) setRolesData(rbac);
    }
    setPermModalUser(u);
    setSelectedPerms(u.effectivePermissions || []);
    setPermReason('');
  };

  const handleSavePermissions = async () => {
    if (!permModalUser) return;
    setActionLoading(true);
    setActionMessage(null);
    try {
      await superadminApi.updateUserPermissions(permModalUser.id, selectedPerms, permReason.trim());
      setPermModalUser(null);
      setPermReason('');
      setActionMessage({ type: 'success', text: `Updated granular permissions for ${permModalUser.fullName}.` });
      loadUsers();
    } catch (err: any) {
      setActionMessage({ type: 'error', text: err?.message || 'Failed to update permissions.' });
    } finally {
      setActionLoading(false);
    }
  };

  const openUserActivity = async (u: AdminUser) => {
    setActivityLoading(true);
    setActivityModal({ user: u, logs: [] });
    try {
      const res = await superadminApi.getUserActivity(u.id, 30);
      setActivityModal(res);
    } catch (err: any) {
      setActionMessage({ type: 'error', text: err?.message || 'Failed to fetch user activity.' });
      setActivityModal(null);
    } finally {
      setActivityLoading(false);
    }
  };

  const handleStatusToggle = async () => {
    if (!statusModalUser) return;
    setActionLoading(true);
    setActionMessage(null);
    try {
      const newStatus = !statusModalUser.isActive;
      await superadminApi.updateUserStatus(statusModalUser.id, newStatus, statusReason);
      setStatusModalUser(null);
      setStatusReason('');
      setActionMessage({
        type: 'success',
        text: `Account ${newStatus ? 'activated' : 'suspended'} successfully.`,
      });
      loadUsers();
    } catch (err: any) {
      setActionMessage({ type: 'error', text: err?.message || 'Failed to update account status.' });
    } finally {
      setActionLoading(false);
    }
  };

  const handleRoleChange = async () => {
    if (!roleModalUser) return;
    setActionLoading(true);
    setActionMessage(null);
    try {
      await superadminApi.updateUserRole(roleModalUser.id, targetRole, roleReason);
      setRoleModalUser(null);
      setRoleReason('');
      setActionMessage({
        type: 'success',
        text: `Role updated to ${targetRole} successfully.`,
      });
      loadUsers();
    } catch (err: any) {
      setActionMessage({ type: 'error', text: err?.message || 'Failed to update user role.' });
    } finally {
      setActionLoading(false);
    }
  };

  const handleRevokeSessions = (userId: string) => {
    setRevokeDialogUserId(userId);
  };

  const confirmRevokeSessions = async () => {
    if (!revokeDialogUserId) return;
    setRevokingSessions(true);
    try {
      await superadminApi.revokeSessions(revokeDialogUserId, 'Superadmin initiated session revocation');
      setRevokeDialogUserId(null);
      setActionMessage({ type: 'success', text: 'All active sessions have been invalidated.' });
      loadUsers();
    } catch (err: any) {
      setActionMessage({ type: 'error', text: err?.message || 'Failed to revoke sessions.' });
    } finally {
      setRevokingSessions(false);
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#142E24] dark:text-[#E6F0EB] font-display">
            Users & Roles Governance
          </h1>
          <p className="text-sm font-medium text-gray-500 dark:text-gray-400 mt-0.5">
            Manage administrative privileges, account lifecycles, and RBAC policies ({totalCount} total)
          </p>
        </div>

        {/* Provision Admin Button */}
        <button
          onClick={() => {
            setProvisionError(null);
            setShowProvisionModal(true);
          }}
          className="flex items-center gap-2 px-4 py-2.5 bg-[#059669] hover:bg-[#047857] text-white rounded-xl text-xs font-bold transition-all shadow-sm cursor-pointer shrink-0"
        >
          <UserPlus className="w-4 h-4" />
          <span>Provision Administrator</span>
        </button>
      </div>

      {provisionedTempPass && (
        <div className="p-4 rounded-2xl border border-amber-300 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-700 text-xs space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="font-bold text-amber-900 dark:text-amber-200">
              One-Time Initial Password for {provisionedTempPass.fullName} ({provisionedTempPass.phone})
            </span>
            <button onClick={() => setProvisionedTempPass(null)} className="cursor-pointer text-amber-700">
              <X className="w-4 h-4" />
            </button>
          </div>
          <p className="text-amber-800 dark:text-amber-300">
            Copy this generated credential now — it will not be shown again:
          </p>
          <div className="flex items-center gap-2">
            <code className="px-2.5 py-1 rounded bg-white dark:bg-[#071912] font-mono font-bold text-[#142E24] dark:text-[#E6F0EB]">
              {provisionedTempPass.temporaryPassword}
            </code>
            <button
              type="button"
              onClick={() => navigator.clipboard?.writeText(provisionedTempPass.temporaryPassword)}
              className="px-2.5 py-1 rounded bg-amber-600 text-white font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <Copy className="w-3 h-3" /> Copy
            </button>
          </div>
        </div>
      )}

      {/* Action Notification Alert */}
      {actionMessage && (
        <div
          className={`p-4 rounded-2xl border text-xs font-medium flex items-center justify-between ${
            actionMessage.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
              : 'bg-red-50 dark:bg-red-950/20 border-red-200 dark:border-red-800 text-red-800 dark:text-red-300'
          }`}
        >
          <span>{actionMessage.text}</span>
          <button onClick={() => setActionMessage(null)} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Governance Tabs */}
      <div className="flex items-center gap-2 border-b border-[#E3EAE5] dark:border-[#163D2F] pb-3">
        <button
          onClick={() => setActiveTab('users')}
          className={`px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${
            activeTab === 'users'
              ? 'bg-[#027A5B] text-white'
              : 'bg-white dark:bg-[#0A2218] text-gray-600 dark:text-gray-300 border border-[#E3EAE5] dark:border-[#163D2F]'
          }`}
        >
          User & Admin Directory ({totalCount})
        </button>
        <button
          onClick={() => setActiveTab('roles')}
          className={`px-4 py-2 rounded-xl text-xs font-bold cursor-pointer flex items-center gap-1.5 ${
            activeTab === 'roles'
              ? 'bg-[#027A5B] text-white'
              : 'bg-white dark:bg-[#0A2218] text-gray-600 dark:text-gray-300 border border-[#E3EAE5] dark:border-[#163D2F]'
          }`}
        >
          <ShieldCheck className="w-3.5 h-3.5" /> Role & Permission Matrix
        </button>
      </div>

      {activeTab === 'roles' && rolesData && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {rolesData.roles.map((r) => (
            <div
              key={r.role}
              className="bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl p-5 space-y-3"
            >
              <div className="flex items-center justify-between border-b border-gray-100 dark:border-[#163D2F] pb-2.5">
                <div>
                  <h3 className="text-sm font-bold text-[#142E24] dark:text-[#E6F0EB]">{r.role}</h3>
                  <p className="text-[11px] text-gray-500">{r.userCount} registered account(s)</p>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold">
                  {r.permissions.length} permission(s)
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {r.permissions.map((perm) => (
                  <span
                    key={perm}
                    className="px-2 py-0.5 rounded-md bg-gray-100 dark:bg-[#0E261D] text-gray-700 dark:text-gray-300 font-mono text-[10px]"
                  >
                    {perm}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {activeTab === 'users' && (
      <>
      {/* Filter and Search Bar */}
      <div className="bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl p-4 shadow-xs flex flex-col md:flex-row gap-3 items-center justify-between">
        <div className="w-full md:w-80 relative">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            placeholder="Search by name, phone, or email..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            className="w-full pl-10 pr-4 py-2 text-xs bg-[#F4F7F5] dark:bg-[#0E261D] text-[#1E3028] dark:text-[#E2EBE6] rounded-xl border border-transparent focus:border-[#10B981] focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-3 w-full md:w-auto">
          {/* Role Filter */}
          <select
            value={roleFilter}
            onChange={(e) => {
              setRoleFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-xs font-semibold bg-[#F4F7F5] dark:bg-[#0E261D] border border-transparent dark:border-[#163D2F] rounded-xl text-[#142E24] dark:text-[#E2EAE5] focus:outline-none cursor-pointer"
          >
            <option value="ALL">All Roles</option>
            <option value="SUPERADMIN">Superadmin</option>
            <option value="ADMIN">Admin</option>
            <option value="FARMER">Farmer</option>
            <option value="BUYER">Buyer</option>
            <option value="DELIVERY_WORKER">Delivery Worker</option>
          </select>

          {/* Status Filter */}
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-xs font-semibold bg-[#F4F7F5] dark:bg-[#0E261D] border border-transparent dark:border-[#163D2F] rounded-xl text-[#142E24] dark:text-[#E2EAE5] focus:outline-none cursor-pointer"
          >
            <option value="ALL">All Status</option>
            <option value="ACTIVE">Active</option>
            <option value="INACTIVE">Suspended</option>
          </select>

          {/* Verification Filter */}
          <select
            value={verificationFilter}
            onChange={(e) => {
              setVerificationFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-xs font-semibold bg-[#F4F7F5] dark:bg-[#0E261D] border border-transparent dark:border-[#163D2F] rounded-xl text-[#142E24] dark:text-[#E2EAE5] focus:outline-none cursor-pointer"
          >
            <option value="ALL">All Verifications</option>
            <option value="PENDING">Pending Review</option>
            <option value="VERIFIED">Verified</option>
            <option value="REJECTED">Rejected</option>
          </select>

          <button
            onClick={() => loadUsers()}
            title="Refresh Users"
            className="p-2 text-gray-500 hover:text-emerald-600 rounded-xl hover:bg-gray-100 dark:hover:bg-[#0E261D] cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Users Table */}
      <div className="bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F8FAF9] dark:bg-[#0D261B] border-b border-[#E3EAE5] dark:border-[#163D2F] text-gray-500 dark:text-gray-400 font-bold uppercase tracking-wider">
              <tr>
                <th className="py-3.5 px-4 sm:px-6">User / Account</th>
                <th className="py-3.5 px-4">Contact</th>
                <th className="py-3.5 px-4">Role</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="py-3.5 px-4">Verification</th>
                <th className="py-3.5 px-4">Created Date</th>
                <th className="py-3.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-[#163D2F]">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-gray-400">
                    Loading administrative accounts...
                  </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-gray-400">
                    No users found matching current filters.
                  </td>
                </tr>
              ) : (
                users.map((u) => (
                  <tr key={u.id} className="hover:bg-gray-50/50 dark:hover:bg-[#0E3524]/30 transition-colors">
                    <td className="py-3 px-4 sm:px-6">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-emerald-100 dark:bg-[#164C35] text-emerald-800 dark:text-emerald-200 font-bold flex items-center justify-center shrink-0">
                          {u.fullName.slice(0, 2).toUpperCase()}
                        </div>
                        <div>
                          <p className="font-bold text-[#142E24] dark:text-[#E6F0EB]">{u.fullName}</p>
                          <p className="text-[10px] text-gray-400">ID: {u.id.slice(0, 8)}...</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-gray-800 dark:text-gray-200">{u.phone}</p>
                      {u.email && <p className="text-[11px] text-gray-400">{u.email}</p>}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                          u.role === 'SUPERADMIN'
                            ? 'bg-purple-100 text-purple-800 dark:bg-purple-950/40 dark:text-purple-300 ring-1 ring-purple-300'
                            : u.role === 'ADMIN'
                            ? 'bg-blue-100 text-blue-800 dark:bg-blue-950/40 dark:text-blue-300'
                            : u.role === 'FARMER'
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                            : u.role === 'BUYER'
                            ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                            : 'bg-teal-100 text-teal-800 dark:bg-teal-950/40 dark:text-teal-300'
                        }`}
                      >
                        {u.role}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                          u.isActive
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                            : 'bg-red-100 text-red-700 dark:bg-red-950/40 dark:text-red-300'
                        }`}
                      >
                        {u.isActive ? <CheckCircle2 className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
                        {u.isActive ? 'Active' : 'Suspended'}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      {u.role === 'FARMER' ? (
                        <div className="space-y-1">
                          <button
                            type="button"
                            onClick={() => {
                              setInspectUser(u);
                              setDecisionNote(u.farmerProfile?.verificationNote || '');
                            }}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold cursor-pointer transition-all ${
                              u.farmerProfile?.verificationStatus === 'VERIFIED'
                                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300 hover:bg-emerald-200'
                                : u.farmerProfile?.verificationStatus === 'REJECTED'
                                ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/40 dark:text-rose-300 hover:bg-rose-200'
                                : 'bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200 ring-1 ring-amber-400 hover:bg-amber-200 animate-pulse'
                            }`}
                          >
                            {u.farmerProfile?.verificationStatus === 'VERIFIED' ? (
                              <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                            ) : u.farmerProfile?.verificationStatus === 'REJECTED' ? (
                              <XCircle className="w-3 h-3 text-rose-600" />
                            ) : (
                              <Clock className="w-3 h-3 text-amber-600" />
                            )}
                            <span>
                              {u.farmerProfile?.verificationStatus === 'VERIFIED'
                                ? 'Verified'
                                : u.farmerProfile?.verificationStatus === 'REJECTED'
                                ? 'Rejected'
                                : 'Review & Verify'}
                            </span>
                          </button>
                          {u.farmerProfile?.farmName && (
                            <p className="text-[10px] text-gray-400 truncate max-w-[120px]">
                              {u.farmerProfile.farmName}
                            </p>
                          )}
                        </div>
                      ) : u.role === 'DELIVERY_WORKER' ? (
                        <div className="space-y-1">
                          <button
                            type="button"
                            onClick={() => {
                              setInspectUser(u);
                              setDecisionNote(u.deliveryProfile?.verificationNote || '');
                            }}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold cursor-pointer transition-all ${
                              u.deliveryProfile?.verificationStatus === 'VERIFIED'
                                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300 hover:bg-emerald-200'
                                : u.deliveryProfile?.verificationStatus === 'REJECTED'
                                ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/40 dark:text-rose-300 hover:bg-rose-200'
                                : 'bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200 ring-1 ring-amber-400 hover:bg-amber-200 animate-pulse'
                            }`}
                          >
                            {u.deliveryProfile?.verificationStatus === 'VERIFIED' ? (
                              <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                            ) : u.deliveryProfile?.verificationStatus === 'REJECTED' ? (
                              <XCircle className="w-3 h-3 text-rose-600" />
                            ) : (
                              <Clock className="w-3 h-3 text-amber-600" />
                            )}
                            <span>
                              {u.deliveryProfile?.verificationStatus === 'VERIFIED'
                                ? 'Verified'
                                : u.deliveryProfile?.verificationStatus === 'REJECTED'
                                ? 'Rejected'
                                : 'Review & Verify'}
                            </span>
                          </button>
                          {u.deliveryProfile?.vehicleType && (
                            <p className="text-[10px] text-gray-400 truncate max-w-[120px]">
                              {u.deliveryProfile.vehicleType}
                            </p>
                          )}
                        </div>
                      ) : (
                        <span className="text-[11px] text-gray-400">
                          {u.isVerified ? 'Verified' : 'Standard'}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-gray-500 dark:text-gray-400 text-[11px]">
                      {new Date(u.createdAt).toLocaleDateString()}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        {u.role === 'ADMIN' && (
                          <button
                            title="Assign Admin Permissions"
                            onClick={() => openPermissionsModal(u)}
                            className="p-1.5 rounded-lg border border-blue-200 dark:border-blue-900/50 text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/30 cursor-pointer"
                          >
                            <KeyRound className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          title="Inspect User & Admin Activity Logs"
                          onClick={() => openUserActivity(u)}
                          className="p-1.5 rounded-lg border border-gray-200 dark:border-[#163D2F] text-gray-600 dark:text-gray-300 hover:border-emerald-500 cursor-pointer"
                        >
                          <Activity className="w-3.5 h-3.5" />
                        </button>
                        {/* Edit Role Button */}
                        <button
                          onClick={() => {
                            setRoleModalUser(u);
                            setTargetRole(u.role === 'SUPERADMIN' ? 'ADMIN' : 'SUPERADMIN');
                            setRoleReason('');
                          }}
                          className="px-2.5 py-1 rounded-lg border border-gray-200 dark:border-[#163D2F] text-[11px] font-semibold hover:border-emerald-500 hover:text-emerald-600 cursor-pointer"
                        >
                          Role
                        </button>

                        {/* Status Toggle Button */}
                        <button
                          onClick={() => {
                            setStatusModalUser(u);
                            setStatusReason('');
                          }}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                            u.isActive
                              ? 'text-red-600 hover:bg-red-50 dark:hover:bg-red-950/20'
                              : 'text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/20'
                          }`}
                        >
                          {u.isActive ? 'Suspend' : 'Activate'}
                        </button>

                        {/* Revoke Sessions */}
                        <button
                          title="Invalidate all active sessions"
                          onClick={() => handleRevokeSessions(u.id)}
                          className="p-1 text-gray-400 hover:text-red-600 rounded-lg hover:bg-gray-100 dark:hover:bg-[#0E261D] cursor-pointer"
                        >
                          <LogOut className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Controls */}
        <div className="px-6 py-3.5 bg-[#F8FAF9] dark:bg-[#0D261B] border-t border-[#E3EAE5] dark:border-[#163D2F] flex items-center justify-between text-xs">
          <span className="text-gray-500 dark:text-gray-400">
            Page {page} of {totalPages || 1}
          </span>
          <div className="flex items-center gap-2">
            <button
              disabled={page <= 1}
              onClick={() => setPage(page - 1)}
              className="px-3 py-1.5 rounded-lg border border-gray-200 dark:border-[#163D2F] disabled:opacity-40 hover:bg-white dark:hover:bg-[#0A2218] cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              disabled={page >= totalPages}
              onClick={() => setPage(page + 1)}
              className="px-3 py-1.5 rounded-lg border border-gray-200 dark:border-[#163D2F] disabled:opacity-40 hover:bg-white dark:hover:bg-[#0A2218] cursor-pointer"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
      </>
      )}

      {/* ─── Modal 1: Provision Administrator ───────────────────────────────── */}
      {showProvisionModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl w-full max-w-md p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-gray-100 dark:border-[#163D2F] pb-3">
              <h3 className="text-base font-bold text-[#142E24] dark:text-[#E6F0EB]">
                Provision Administrator
              </h3>
              <button
                onClick={() => setShowProvisionModal(false)}
                className="text-gray-400 hover:text-gray-600 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {provisionError && (
              <div className="p-3 bg-red-50 text-red-700 text-xs rounded-xl flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{provisionError}</span>
              </div>
            )}

            <form onSubmit={handleProvisionSubmit} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold mb-1 text-gray-700 dark:text-gray-300">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Abebe Bekele"
                  value={provisionForm.fullName}
                  onChange={(e) => setProvisionForm({ ...provisionForm, fullName: e.target.value })}
                  className="w-full px-3 py-2 bg-[#F4F7F5] dark:bg-[#0E261D] rounded-xl border border-transparent focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold mb-1 text-gray-700 dark:text-gray-300">
                  Ethiopian Phone Number *
                </label>
                <input
                  type="text"
                  required
                  placeholder="0911223344 or +251911..."
                  value={provisionForm.phone}
                  onChange={(e) => setProvisionForm({ ...provisionForm, phone: e.target.value })}
                  className="w-full px-3 py-2 bg-[#F4F7F5] dark:bg-[#0E261D] rounded-xl border border-transparent focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold mb-1 text-gray-700 dark:text-gray-300">
                  Email Address (Optional)
                </label>
                <input
                  type="email"
                  placeholder="admin@agrimarket.et"
                  value={provisionForm.email}
                  onChange={(e) => setProvisionForm({ ...provisionForm, email: e.target.value })}
                  className="w-full px-3 py-2 bg-[#F4F7F5] dark:bg-[#0E261D] rounded-xl border border-transparent focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold mb-1 text-gray-700 dark:text-gray-300">
                  Role Assignment *
                </label>
                <select
                  value={provisionForm.role}
                  onChange={(e) =>
                    setProvisionForm({ ...provisionForm, role: e.target.value as 'ADMIN' | 'SUPERADMIN' })
                  }
                  className="w-full px-3 py-2 bg-[#F4F7F5] dark:bg-[#0E261D] rounded-xl border border-transparent focus:border-emerald-500 focus:outline-none cursor-pointer"
                >
                  <option value="ADMIN">ADMIN (Operations Administrator)</option>
                  <option value="SUPERADMIN">SUPERADMIN (Full Platform Governance)</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold mb-1 text-gray-700 dark:text-gray-300">
                  Temporary Initial Password
                </label>
                <input
                  type="password"
                  placeholder="Defaults to AdminPassword123!"
                  value={provisionForm.password}
                  onChange={(e) => setProvisionForm({ ...provisionForm, password: e.target.value })}
                  className="w-full px-3 py-2 bg-[#F4F7F5] dark:bg-[#0E261D] rounded-xl border border-transparent focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div className="pt-3 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowProvisionModal(false)}
                  className="px-4 py-2 border border-gray-200 dark:border-[#163D2F] rounded-xl text-gray-600 dark:text-gray-300 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={provisionLoading}
                  className="px-5 py-2 bg-[#059669] hover:bg-[#047857] text-white font-bold rounded-xl transition-all cursor-pointer disabled:opacity-50"
                >
                  {provisionLoading ? 'Provisioning...' : 'Confirm Provision'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── Modal 2: Account Status Toggle (Activate/Suspend) ───────────────── */}
      {statusModalUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl w-full max-w-md p-6 shadow-2xl space-y-4 text-xs">
            <h3 className="text-base font-bold text-[#142E24] dark:text-[#E6F0EB]">
              {statusModalUser.isActive ? 'Suspend User Account' : 'Activate User Account'}
            </h3>
            <p className="text-gray-600 dark:text-gray-300">
              Are you sure you want to {statusModalUser.isActive ? 'suspend' : 'activate'} the account for{' '}
              <strong className="text-emerald-700 dark:text-emerald-400">{statusModalUser.fullName}</strong> ({statusModalUser.phone})?
            </p>
            {statusModalUser.role === 'SUPERADMIN' && statusModalUser.isActive && (
              <div className="p-3 bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/40 rounded-xl text-amber-800 dark:text-amber-300">
                ⚠️ Platform Rule: You cannot suspend this account if it is the sole active Superadmin.
              </div>
            )}
            <div>
              <label className="block font-semibold mb-1">Administrative Reason / Justification</label>
              <textarea
                rows={2}
                placeholder="Enter audit explanation..."
                value={statusReason}
                onChange={(e) => setStatusReason(e.target.value)}
                className="w-full px-3 py-2 bg-[#F4F7F5] dark:bg-[#0E261D] rounded-xl border border-transparent focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                onClick={() => setStatusModalUser(null)}
                className="px-4 py-2 border border-gray-200 dark:border-[#163D2F] rounded-xl cursor-pointer"
              >
                Cancel
              </button>
              <button
                disabled={actionLoading}
                onClick={handleStatusToggle}
                className={`px-5 py-2 font-bold text-white rounded-xl transition-all cursor-pointer ${
                  statusModalUser.isActive ? 'bg-red-600 hover:bg-red-700' : 'bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                {actionLoading ? 'Updating...' : statusModalUser.isActive ? 'Confirm Suspension' : 'Confirm Activation'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── Modal 3: Change Role ───────────────────────────────────────────── */}
      {roleModalUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl w-full max-w-md p-6 shadow-2xl space-y-4 text-xs">
            <h3 className="text-base font-bold text-[#142E24] dark:text-[#E6F0EB]">
              Change Administrative Role
            </h3>
            <p className="text-gray-600 dark:text-gray-300">
              Update role for <strong>{roleModalUser.fullName}</strong>. Current role: <span className="font-bold">{roleModalUser.role}</span>.
            </p>
            <div>
              <label className="block font-semibold mb-1">Target Privilege Role</label>
              <select
                value={targetRole}
                onChange={(e) => setTargetRole(e.target.value)}
                className="w-full px-3 py-2 bg-[#F4F7F5] dark:bg-[#0E261D] rounded-xl border border-transparent focus:border-emerald-500 focus:outline-none cursor-pointer"
              >
                <option value="ADMIN">ADMIN (Operations Administrator)</option>
                <option value="SUPERADMIN">SUPERADMIN (Full Platform Governance)</option>
                <option value="FARMER">FARMER</option>
                <option value="BUYER">BUYER</option>
                <option value="DELIVERY_WORKER">DELIVERY_WORKER</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Reason for role adjustment</label>
              <input
                type="text"
                placeholder="e.g. Promoted to Senior Operations Lead"
                value={roleReason}
                onChange={(e) => setRoleReason(e.target.value)}
                className="w-full px-3 py-2 bg-[#F4F7F5] dark:bg-[#0E261D] rounded-xl border border-transparent focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                onClick={() => setRoleModalUser(null)}
                className="px-4 py-2 border border-gray-200 dark:border-[#163D2F] rounded-xl cursor-pointer"
              >
                Cancel
              </button>
              <button
                disabled={actionLoading}
                onClick={handleRoleChange}
                className="px-5 py-2 font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl transition-all cursor-pointer"
              >
                {actionLoading ? 'Updating...' : 'Save Role Change'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── Modal 4: Superadmin Verification Dossier ─────────────────────── */}
      {inspectUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-3xl w-full max-w-2xl p-6 sm:p-7 shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-gray-100 dark:border-[#163D2F] pb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 flex items-center justify-center font-bold">
                  {inspectUser.role === 'FARMER' ? <Sprout className="w-5 h-5" /> : <Truck className="w-5 h-5" />}
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-[#142E24] dark:text-[#E6F0EB]">
                    {inspectUser.role === 'FARMER' ? 'Farmer Verification Dossier' : 'Courier Verification Dossier'}
                  </h3>
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    {inspectUser.fullName} • {inspectUser.phone}
                  </p>
                </div>
              </div>

              <button
                onClick={() => setInspectUser(null)}
                className="p-1.5 rounded-xl hover:bg-gray-100 dark:hover:bg-white/10 text-gray-400 hover:text-gray-600 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Applicant Summary */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-3 bg-[#F4F7F5] dark:bg-[#0E261D] rounded-xl">
                <div className="text-[10px] text-gray-400 font-bold uppercase">Role</div>
                <div className="font-bold text-emerald-700 dark:text-emerald-400">{inspectUser.role}</div>
              </div>
              <div className="p-3 bg-[#F4F7F5] dark:bg-[#0E261D] rounded-xl">
                <div className="text-[10px] text-gray-400 font-bold uppercase">Phone</div>
                <div className="font-bold text-gray-800 dark:text-gray-200 truncate">{inspectUser.phone}</div>
              </div>
              <div className="p-3 bg-[#F4F7F5] dark:bg-[#0E261D] rounded-xl">
                <div className="text-[10px] text-gray-400 font-bold uppercase">Email</div>
                <div className="font-bold text-gray-800 dark:text-gray-200 truncate">{inspectUser.email || 'None'}</div>
              </div>
              <div className="p-3 bg-[#F4F7F5] dark:bg-[#0E261D] rounded-xl">
                <div className="text-[10px] text-gray-400 font-bold uppercase">State</div>
                <div className="font-bold text-emerald-600">
                  {inspectUser.farmerProfile?.verificationStatus || inspectUser.deliveryProfile?.verificationStatus || 'PENDING'}
                </div>
              </div>
            </div>

            {/* Farmer Specific Credentials */}
            {inspectUser.role === 'FARMER' && inspectUser.farmerProfile && (
              <div className="space-y-3 p-4 bg-emerald-50/50 dark:bg-emerald-950/20 rounded-2xl border border-emerald-100 dark:border-emerald-900/40 text-xs">
                <div className="font-bold text-[#142E24] dark:text-[#E6F0EB] flex items-center justify-between">
                  <span>Farm Entity &amp; Produce Specialization</span>
                  {inspectUser.farmerProfile.isOrganic && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] bg-emerald-200/80 dark:bg-emerald-900 text-emerald-900 dark:text-emerald-100 font-bold">
                      Organic Certified
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                  <div><strong>Farm Name:</strong> {inspectUser.farmerProfile.farmName}</div>
                  <div>
                    <strong>Coordinates:</strong>{' '}
                    {inspectUser.farmerProfile.farmLatitude}, {inspectUser.farmerProfile.farmLongitude}
                  </div>
                  {inspectUser.farmerProfile.farmDescription && (
                    <div className="sm:col-span-2 text-gray-600 dark:text-gray-300">
                      <strong>Description:</strong> {inspectUser.farmerProfile.farmDescription}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Delivery Courier Specific Credentials */}
            {inspectUser.role === 'DELIVERY_WORKER' && inspectUser.deliveryProfile && (
              <div className="space-y-3 p-4 bg-teal-50/50 dark:bg-teal-950/20 rounded-2xl border border-teal-100 dark:border-teal-900/40 text-xs">
                <div className="font-bold text-[#142E24] dark:text-[#E6F0EB]">
                  Delivery Fleet &amp; Vehicle Compliance
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                  <div><strong>Vehicle Type:</strong> {inspectUser.deliveryProfile.vehicleType}</div>
                  <div><strong>License Plate:</strong> {inspectUser.deliveryProfile.vehiclePlate || 'N/A'}</div>
                  <div><strong>Payload Capacity:</strong> {inspectUser.deliveryProfile.vehicleCapacityKg || 'N/A'} kg</div>
                  <div><strong>Fleet Availability:</strong> {inspectUser.deliveryProfile.availability || 'OFFLINE'}</div>
                </div>
              </div>
            )}

            {/* Attached Identity & Legal Documents */}
            <div className="space-y-3">
              <h4 className="text-xs font-bold text-gray-600 dark:text-gray-400 uppercase tracking-wider">
                Submitted Verification Documents
              </h4>
              {(() => {
                const docs =
                  inspectUser.farmerProfile?.verificationDocuments ||
                  inspectUser.deliveryProfile?.verificationDocuments;

                if (!docs) {
                  return <p className="text-xs text-gray-400 italic">No document payload attached on file.</p>;
                }

                return (
                  <div className="space-y-2">
                    {/* National ID / Kebele card */}
                    <div className="p-3 rounded-xl border border-gray-100 dark:border-white/5 bg-gray-50/60 dark:bg-white/5 flex items-center justify-between text-xs">
                      <div>
                        <div className="font-bold text-[#142E24] dark:text-[#E6F0EB]">
                          {docs.identityType || 'National / Kebele ID Document'}
                        </div>
                        <div className="text-[11px] text-gray-400">
                          Doc Number: {docs.identityNumber || 'N/A'}
                        </div>
                      </div>
                      {docs.identityDocUrl ? (
                        <button
                          type="button"
                          disabled={openingDoc === 'identity'}
                          onClick={() => handleOpenDocument(docs.identityDocUrl, 'identity')}
                          className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 flex items-center gap-1.5 disabled:opacity-60"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>{openingDoc === 'identity' ? 'Opening…' : 'View Document'}</span>
                          <ExternalLink className="w-3 h-3" />
                        </button>
                      ) : (
                        <span className="text-[11px] text-gray-400 italic">No file image attached</span>
                      )}
                    </div>

                    {/* Fayda National ID */}
                    {(docs.faydaNumber || docs.faydaDocUrl) && (
                      <div className="p-3 rounded-xl border border-gray-100 dark:border-white/5 bg-gray-50/60 dark:bg-white/5 flex items-center justify-between text-xs">
                        <div>
                          <div className="font-bold text-[#142E24] dark:text-[#E6F0EB]">
                            Fayda National ID
                          </div>
                          <div className="text-[11px] text-gray-400">
                            Fayda No: {docs.faydaNumber || 'N/A'}
                          </div>
                        </div>
                        {docs.faydaDocUrl ? (
                          <button
                            type="button"
                            disabled={openingDoc === 'fayda'}
                            onClick={() => handleOpenDocument(docs.faydaDocUrl, 'fayda')}
                            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 flex items-center gap-1.5 disabled:opacity-60"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            <span>{openingDoc === 'fayda' ? 'Opening…' : 'View Fayda ID'}</span>
                            <ExternalLink className="w-3 h-3" />
                          </button>
                        ) : (
                          <span className="text-[11px] text-gray-400 italic">No Fayda document attached</span>
                        )}
                      </div>
                    )}

                    {/* Farmer Land Certificate */}
                    {docs.landCertificateUrl && (
                      <div className="p-3 rounded-xl border border-gray-100 dark:border-white/5 bg-gray-50/60 dark:bg-white/5 flex items-center justify-between text-xs">
                        <div>
                          <div className="font-bold text-[#142E24] dark:text-[#E6F0EB]">
                            Land Ownership Certificate
                          </div>
                          <div className="text-[11px] text-gray-400">Certified farm plot evidence</div>
                        </div>
                        <button
                          type="button"
                          disabled={openingDoc === 'land'}
                          onClick={() => handleOpenDocument(docs.landCertificateUrl, 'land')}
                          className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 flex items-center gap-1.5 disabled:opacity-60"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>{openingDoc === 'land' ? 'Opening…' : 'View Certificate'}</span>
                          <ExternalLink className="w-3 h-3" />
                        </button>
                      </div>
                    )}

                    {/* Worker Driver License */}
                    {docs.driverLicenseDocUrl && (
                      <div className="p-3 rounded-xl border border-gray-100 dark:border-white/5 bg-gray-50/60 dark:bg-white/5 flex items-center justify-between text-xs">
                        <div>
                          <div className="font-bold text-[#142E24] dark:text-[#E6F0EB]">
                            Driver License Document
                          </div>
                          <div className="text-[11px] text-gray-400">
                            License No: {docs.driverLicenseNumber || 'N/A'}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={openingDoc === 'license'}
                          onClick={() => handleOpenDocument(docs.driverLicenseDocUrl, 'license')}
                          className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800 flex items-center gap-1.5 disabled:opacity-60"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>{openingDoc === 'license' ? 'Opening…' : 'View License'}</span>
                          <ExternalLink className="w-3 h-3" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>

            {/* Decision Notes */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-gray-700 dark:text-gray-300">
                Superadmin Decision Notes / Justification
              </label>
              <textarea
                rows={2}
                value={decisionNote}
                onChange={(e) => setDecisionNote(e.target.value)}
                placeholder="Enter regulatory review notes or rejection reason..."
                className="w-full px-3 py-2 text-xs rounded-xl border border-gray-200 dark:border-white/10 bg-[#F4F7F5] dark:bg-[#0E261D] text-[#142E24] dark:text-[#E6F0EB] focus:outline-none focus:border-emerald-500"
              />
            </div>

            {/* Modal Actions */}
            <div className="pt-2 flex items-center justify-end gap-2.5 border-t border-gray-100 dark:border-[#163D2F]">
              <button
                type="button"
                disabled={updatingVerification}
                onClick={() => handleVerify('REJECTED')}
                className="px-4 py-2.5 rounded-xl text-xs font-bold bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 dark:hover:bg-rose-900/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 cursor-pointer transition-colors"
              >
                Reject Application
              </button>

              <button
                type="button"
                disabled={updatingVerification}
                onClick={() => handleVerify('VERIFIED')}
                className="px-5 py-2.5 rounded-xl text-xs font-bold bg-[#059669] hover:bg-[#047857] text-white shadow-sm cursor-pointer transition-colors"
              >
                Approve &amp; Verify Account
              </button>
            </div>
          </div>
        </div>
      )}

      <UrlSearchParamSync onSync={setSearch} />

      <ActionDialogModal
        open={Boolean(revokeDialogUserId)}
        mode="confirm"
        danger
        title="Revoke Active User Sessions"
        description="Are you sure you want to invalidate all active refresh tokens and sessions for this user?"
        confirmLabel="Revoke Sessions"
        loading={revokingSessions}
        onConfirm={confirmRevokeSessions}
        onClose={() => setRevokeDialogUserId(null)}
      />

      {/* Modal 5: Admin Permissions Editor */}
      {permModalUser && rolesData && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl w-full max-w-xl p-6 shadow-2xl space-y-4 text-xs max-h-[88vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-gray-100 dark:border-[#163D2F] pb-3">
              <div>
                <h3 className="text-base font-bold text-[#142E24] dark:text-[#E6F0EB]">
                  Assign Admin Permissions — {permModalUser.fullName}
                </h3>
                <p className="text-[11px] text-gray-500">
                  Enforce least-privilege backend access; active sessions are automatically rotated on change.
                </p>
              </div>
              <button onClick={() => setPermModalUser(null)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-64 overflow-y-auto pr-1">
              {rolesData.catalog
                .filter((c) => c.scope === 'ADMIN')
                .map((perm) => {
                  const checked = selectedPerms.includes(perm.key);
                  return (
                    <label
                      key={perm.key}
                      className={`p-2.5 rounded-xl border flex items-start gap-2 cursor-pointer ${
                        checked
                          ? 'border-emerald-400 bg-emerald-50/50 dark:bg-emerald-950/30'
                          : 'border-gray-200 dark:border-[#163D2F]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSelectedPerms((prev) =>
                            checked ? prev.filter((p) => p !== perm.key) : [...prev, perm.key]
                          )
                        }
                        className="mt-0.5 accent-emerald-600"
                      />
                      <div>
                        <p className="font-mono font-bold text-[11px]">{perm.key}</p>
                        <p className="text-[10px] text-gray-500 dark:text-gray-400">{perm.description}</p>
                      </div>
                    </label>
                  );
                })}
            </div>

            <div>
              <label className="block font-semibold mb-1">Governance Audit Reason *</label>
              <input
                type="text"
                required
                value={permReason}
                onChange={(e) => setPermReason(e.target.value)}
                placeholder="e.g. Scoped administrator to verification & moderation only"
                className="w-full px-3 py-2 bg-[#F4F7F5] dark:bg-[#0E261D] rounded-xl"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPermModalUser(null)}
                className="px-4 py-2 border border-gray-200 dark:border-[#163D2F] rounded-xl cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={actionLoading || permReason.trim().length < 3}
                onClick={handleSavePermissions}
                className="px-4 py-2 bg-[#027A5B] hover:bg-[#038C68] text-white font-bold rounded-xl disabled:opacity-50 cursor-pointer"
              >
                {actionLoading ? 'Saving...' : 'Save Permissions'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal 6: Admin / User Activity Inspector */}
      {activityModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl w-full max-w-2xl p-6 shadow-2xl space-y-4 text-xs max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-gray-100 dark:border-[#163D2F] pb-3">
              <div>
                <h3 className="text-base font-bold text-[#142E24] dark:text-[#E6F0EB]">
                  Activity & Security Audit — {activityModal.user?.fullName}
                </h3>
                <p className="text-[11px] text-gray-500">{activityModal.user?.role}</p>
              </div>
              <button onClick={() => setActivityModal(null)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            {activityLoading ? (
              <p className="text-center py-8 text-gray-500">Loading activity logs...</p>
            ) : (activityModal.logs || []).length === 0 ? (
              <p className="text-center py-8 text-gray-500">No audit events recorded for this account.</p>
            ) : (
              <div className="space-y-2 max-h-96 overflow-y-auto">
                {activityModal.logs.map((log: any) => (
                  <div
                    key={log.id}
                    className="p-3 rounded-xl bg-gray-50 dark:bg-[#0E261D] flex items-start justify-between gap-3"
                  >
                    <div>
                      <p className="font-bold">
                        {log.action} · {log.entityType} ({log.entityId})
                      </p>
                      <p className="text-gray-500 dark:text-gray-400">
                        {log.reason || 'Recorded action'} {log.ipAddress ? `· IP ${log.ipAddress}` : ''}
                      </p>
                    </div>
                    <span className="text-[10px] text-gray-400 shrink-0">
                      {new Date(log.occurredAt).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

