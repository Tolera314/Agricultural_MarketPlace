'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Headphones,
  Search,
  RefreshCw,
  CheckCircle2,
  Clock,
  MessageSquare,
} from 'lucide-react';
import { adminApi, PaginationMeta } from '@/lib/adminApi';
import { PaginationBar } from '@/components/ui/PaginationBar';
import { SlideOverDrawer } from '@/components/ui/SlideOverDrawer';

interface SupportTicketRow {
  id: string;
  subject: string;
  message: string;
  category: string;
  status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED' | string;
  reply?: string | null;
  orderId?: string | null;
  createdAt: string;
  updatedAt: string;
  buyer?: {
    id: string;
    fullName: string;
    phone?: string | null;
    email?: string | null;
    role?: string;
  } | null;
  order?: {
    id: string;
    status: string;
    totalAmount?: number | string;
  } | null;
}

const STATUS_BADGES: Record<string, string> = {
  OPEN: 'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300',
  IN_PROGRESS: 'bg-sky-100 text-sky-800 dark:bg-sky-950/50 dark:text-sky-300',
  RESOLVED: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300',
  CLOSED: 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300',
};

export default function AdminSupportTicketsPage() {
  const [tickets, setTickets] = useState<SupportTicketRow[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>({ total: 0, page: 1, limit: 20, totalPages: 1 });
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<SupportTicketRow | null>(null);
  const [replyText, setReplyText] = useState('');
  const [nextStatus, setNextStatus] = useState<'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED'>('IN_PROGRESS');
  const [saving, setSaving] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);

  const loadTickets = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminApi.getSupportTicketsPaginated({
        status: statusFilter || undefined,
        search: search.trim() || undefined,
        page,
        limit,
      });
      setTickets(Array.isArray(res.items) ? res.items : []);
      setMeta(res.meta);
    } catch (err: any) {
      setError(err?.message || 'Failed to load support tickets.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search, page, limit]);

  useEffect(() => {
    void loadTickets();
  }, [loadTickets]);

  const openTicketModal = (ticket: SupportTicketRow) => {
    setSelected(ticket);
    setReplyText(ticket.reply || '');
    setNextStatus(
      ticket.status === 'OPEN'
        ? 'IN_PROGRESS'
        : (['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'].includes(ticket.status)
            ? (ticket.status as 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED')
            : 'RESOLVED')
    );
  };

  const handleSaveTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setSaving(true);
    setError(null);
    try {
      const updated = await adminApi.updateSupportTicket(selected.id, {
        status: nextStatus,
        ...(replyText.trim() ? { reply: replyText.trim() } : {}),
      });
      setTickets((prev) =>
        prev.map((row) => (row.id === selected.id ? { ...row, ...updated } : row))
      );
      setSelected(null);
      setBanner('Support ticket updated successfully.');
      setTimeout(() => setBanner(null), 3500);
    } catch (err: any) {
      setError(err?.message || 'Failed to update support ticket.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#142E24] dark:text-[#E6F0EB] font-display flex items-center gap-2.5">
            <Headphones className="w-6 h-6 text-[#075C3B] dark:text-[#10B981]" />
            <span>Support Tickets &amp; Incident Queue</span>
          </h1>
          <p className="text-sm font-medium text-gray-500 dark:text-gray-400 mt-0.5">
            Triage buyer, farmer, and courier support tickets and send official resolutions.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadTickets()}
          className="flex items-center gap-2 px-4 py-2 bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-xl text-xs font-semibold text-[#142E24] dark:text-[#E2EAE5] hover:border-[#10B981] transition-all cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh</span>
        </button>
      </div>

      {banner && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          <span>{banner}</span>
        </div>
      )}

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-700 dark:text-rose-300 flex items-center justify-between gap-3">
          <span>{error}</span>
          <button type="button" onClick={() => void loadTickets()} className="underline cursor-pointer">
            Retry
          </button>
        </div>
      )}

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
            placeholder="Search by subject, message, user name, or phone..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] text-xs text-[#142E24] dark:text-[#E6F0EB] focus:outline-none focus:border-[#10B981]"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => {
            setPage(1);
            setStatusFilter(e.target.value);
          }}
          className="px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] text-xs font-semibold text-[#142E24] dark:text-[#E6F0EB] focus:outline-none"
        >
          <option value="">All Statuses</option>
          <option value="OPEN">Open</option>
          <option value="IN_PROGRESS">In Progress</option>
          <option value="RESOLVED">Resolved</option>
          <option value="CLOSED">Closed</option>
        </select>
      </div>

      <div className="bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl overflow-hidden shadow-xs">
        {loading ? (
          <div className="py-16 text-center text-xs text-gray-500 dark:text-gray-400">
            Loading support tickets...
          </div>
        ) : tickets.length === 0 ? (
          <div className="py-16 text-center space-y-2">
            <Clock className="w-8 h-8 text-gray-400 mx-auto" />
            <p className="text-sm font-bold text-[#142E24] dark:text-[#E6F0EB]">No matching support tickets</p>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              All submitted support requests for this filter are clear.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-gray-100 dark:divide-[#163D2F]">
            {tickets.map((ticket) => (
              <div
                key={ticket.id}
                className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-gray-50/70 dark:hover:bg-[#0C2A1E]/40 transition-colors"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        STATUS_BADGES[ticket.status] || 'bg-gray-100 text-gray-700'
                      }`}
                    >
                      {ticket.status.replace(/_/g, ' ')}
                    </span>
                    <span className="text-[11px] font-semibold text-gray-500 dark:text-gray-400">
                      {ticket.category}
                    </span>
                    {ticket.orderId && (
                      <span className="text-[11px] font-mono text-emerald-700 dark:text-emerald-400">
                        Order #{ticket.orderId.slice(-6).toUpperCase()}
                      </span>
                    )}
                  </div>
                  <h3 className="text-sm font-bold text-[#142E24] dark:text-[#E6F0EB] truncate">
                    {ticket.subject}
                  </h3>
                  <p className="text-xs text-gray-600 dark:text-gray-400 line-clamp-2">
                    {ticket.message}
                  </p>
                  <p className="text-[11px] text-gray-400">
                    {ticket.buyer?.fullName || 'User'} ({ticket.buyer?.role || 'MEMBER'}
                    {ticket.buyer?.phone ? ` · ${ticket.buyer.phone}` : ''}) ·{' '}
                    {new Date(ticket.createdAt).toLocaleString()}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => openTicketModal(ticket)}
                  title={ticket.reply ? 'Update Response' : 'Respond & Triage'}
                  aria-label={ticket.reply ? 'Update Response' : 'Respond & Triage'}
                  className="shrink-0 p-2 rounded-lg bg-[#075C3B] hover:bg-[#05462D] dark:bg-[#10B981] dark:hover:bg-[#059669] text-white dark:text-[#042117] transition-colors cursor-pointer"
                >
                  <MessageSquare className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}

        <PaginationBar
          page={meta.page}
          totalPages={meta.totalPages}
          totalItems={meta.total}
          pageSize={meta.limit}
          loading={loading}
          itemLabel="tickets"
          onPageChange={(next) => setPage(next)}
          onPageSizeChange={(nextSize) => {
            setPage(1);
            setLimit(nextSize);
          }}
        />
      </div>

      <SlideOverDrawer
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        maxWidthClass="max-w-lg"
        icon={<Headphones className="w-5 h-5 text-emerald-600" />}
        title={selected?.subject || 'Support Ticket'}
        subtitle={
          selected
            ? `From ${selected.buyer?.fullName || 'User'} (${selected.buyer?.phone || selected.buyer?.email || 'No contact'})`
            : undefined
        }
      >
        {selected && (
          <div className="space-y-4">
            <div className="p-3.5 rounded-xl bg-white dark:bg-[#0E1C17] border border-[#E5EDE4] dark:border-[#1E3A2F] text-xs text-gray-700 dark:text-gray-300 leading-relaxed">
              {selected.message}
            </div>

            <form onSubmit={handleSaveTicket} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-gray-700 dark:text-gray-300 mb-1">Ticket Status</label>
                <select
                  value={nextStatus}
                  onChange={(e) => setNextStatus(e.target.value as any)}
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#0E261D] border border-gray-200 dark:border-[#163D2F] text-[#142E24] dark:text-[#E6F0EB]"
                >
                  <option value="OPEN">OPEN</option>
                  <option value="IN_PROGRESS">IN PROGRESS</option>
                  <option value="RESOLVED">RESOLVED</option>
                  <option value="CLOSED">CLOSED</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-gray-700 dark:text-gray-300 mb-1">Official Response / Resolution Note</label>
                <textarea
                  rows={4}
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder="Write your official support response (sent via notification to the user)..."
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#0E261D] border border-gray-200 dark:border-[#163D2F] text-[#142E24] dark:text-[#E6F0EB] focus:outline-none focus:border-[#10B981]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  className="px-4 py-2 rounded-xl bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-[#075C3B] hover:bg-[#05462D] dark:bg-[#10B981] dark:hover:bg-[#059669] text-white dark:text-[#042117] font-bold cursor-pointer disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save Ticket Update'}
                </button>
              </div>
            </form>
          </div>
        )}
      </SlideOverDrawer>
    </div>
  );
}
