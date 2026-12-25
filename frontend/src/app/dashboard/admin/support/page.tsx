'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  Headphones,
  Scale,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  MessageSquare,
  ExternalLink,
  X,
} from 'lucide-react';
import { adminApi, type PaginationMeta } from '@/lib/adminApi';

export default function AdminSupportAndDisputesPage() {
  const [activeTab, setActiveTab] = useState<'disputes' | 'tickets'>('disputes');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Disputes State
  const [disputes, setDisputes] = useState<any[]>([]);
  const [disputeCounts, setDisputeCounts] = useState({ open: 0, underReview: 0, resolved: 0 });
  const [disputeStatus, setDisputeStatus] = useState('ALL');
  const [disputeSearch, setDisputeSearch] = useState('');
  const [disputeMeta, setDisputeMeta] = useState<PaginationMeta>({ page: 1, limit: 25, total: 0, totalPages: 1 });
  const [disputePage, setDisputePage] = useState(1);
  const [disputeModal, setDisputeModal] = useState<any | null>(null);
  const [disputeNextStatus, setDisputeNextStatus] = useState('RESOLVED');
  const [disputeResolution, setDisputeResolution] = useState('');

  // Support Tickets State
  const [tickets, setTickets] = useState<any[]>([]);
  const [ticketStatus, setTicketStatus] = useState('ALL');
  const [ticketCategory, setTicketCategory] = useState('ALL');
  const [ticketMeta, setTicketMeta] = useState<PaginationMeta>({ page: 1, limit: 25, total: 0, totalPages: 1 });
  const [ticketPage, setTicketPage] = useState(1);
  const [ticketModal, setTicketModal] = useState<any | null>(null);
  const [ticketNextStatus, setTicketNextStatus] = useState('RESOLVED');
  const [ticketReply, setTicketReply] = useState('');

  const [submitting, setSubmitting] = useState(false);

  const loadDisputes = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminApi.getDisputes({
        status: disputeStatus,
        search: disputeSearch || undefined,
        page: disputePage,
        limit: 25,
      });
      setDisputes(res.items || []);
      setDisputeCounts(res.counts || { open: 0, underReview: 0, resolved: 0 });
      setDisputeMeta(res.meta || { page: 1, limit: 25, total: 0, totalPages: 1 });
    } catch (err: any) {
      setError(err?.message || 'Unable to load order disputes.');
    } finally {
      setLoading(false);
    }
  }, [disputeStatus, disputeSearch, disputePage]);

  const loadTickets = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminApi.getSupportTickets({
        status: ticketStatus,
        category: ticketCategory,
        page: ticketPage,
        limit: 25,
      });
      setTickets(res.items || []);
      setTicketMeta(res.meta || { page: 1, limit: 25, total: 0, totalPages: 1 });
    } catch (err: any) {
      setError(err?.message || 'Unable to load support tickets.');
    } finally {
      setLoading(false);
    }
  }, [ticketStatus, ticketCategory, ticketPage]);

  useEffect(() => {
    if (activeTab === 'disputes') void loadDisputes();
    else void loadTickets();
  }, [activeTab, loadDisputes, loadTickets]);

  const handleResolveDispute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!disputeModal) return;
    setSubmitting(true);
    setError(null);
    try {
      await adminApi.resolveDispute(disputeModal.id, {
        status: disputeNextStatus,
        resolution: disputeResolution.trim(),
      });
      setFeedback(`Dispute for order ${disputeModal.orderId.slice(0, 8)} updated to ${disputeNextStatus}.`);
      setDisputeModal(null);
      await loadDisputes();
      setTimeout(() => setFeedback(null), 4000);
    } catch (err: any) {
      setError(err?.message || 'Failed to resolve dispute.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ticketModal) return;
    setSubmitting(true);
    setError(null);
    try {
      await adminApi.updateSupportTicket(ticketModal.id, {
        status: ticketNextStatus,
        reply: ticketReply.trim() || undefined,
      });
      setFeedback(`Support ticket "${ticketModal.subject}" updated to ${ticketNextStatus}.`);
      setTicketModal(null);
      await loadTickets();
      setTimeout(() => setFeedback(null), 4000);
    } catch (err: any) {
      setError(err?.message || 'Failed to update support ticket.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#142E24] dark:text-[#E6F0EB] font-display flex items-center gap-2">
            <Headphones className="w-6 h-6 text-[#059669]" />
            <span>Support Tickets & Order Disputes</span>
          </h1>
          <p className="text-sm font-medium text-gray-500 dark:text-gray-400 mt-0.5">
            Investigate customer disputes, track outcomes, and reply to incoming platform support requests.
          </p>
        </div>

        <button
          onClick={() => (activeTab === 'disputes' ? loadDisputes() : loadTickets())}
          className="flex items-center gap-2 px-4 py-2 bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-xl text-xs font-semibold text-[#142E24] dark:text-[#E2EAE5] hover:border-[#10B981] cursor-pointer self-start"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {feedback && (
        <div className="p-3.5 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold text-emerald-800 dark:text-emerald-300 rounded-xl flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          <span>{feedback}</span>
        </div>
      )}

      {error && (
        <div className="p-3.5 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-700 dark:text-rose-300 rounded-xl flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4" />
            <span>{error}</span>
          </div>
          <button onClick={() => setError(null)} className="underline cursor-pointer">Dismiss</button>
        </div>
      )}

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-[#E3EAE5] dark:border-[#163D2F] pb-3">
        <button
          onClick={() => setActiveTab('disputes')}
          className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer transition-colors ${
            activeTab === 'disputes'
              ? 'bg-[#027A5B] text-white'
              : 'bg-white dark:bg-[#0A2218] text-gray-600 dark:text-gray-300 border border-[#E3EAE5] dark:border-[#163D2F]'
          }`}
        >
          <Scale className="w-4 h-4" />
          <span>Order Disputes ({disputeCounts.open + disputeCounts.underReview} Active)</span>
        </button>

        <button
          onClick={() => setActiveTab('tickets')}
          className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer transition-colors ${
            activeTab === 'tickets'
              ? 'bg-[#027A5B] text-white'
              : 'bg-white dark:bg-[#0A2218] text-gray-600 dark:text-gray-300 border border-[#E3EAE5] dark:border-[#163D2F]'
          }`}
        >
          <MessageSquare className="w-4 h-4" />
          <span>Support Tickets</span>
        </button>
      </div>

      {/* DISPUTES PANEL */}
      {activeTab === 'disputes' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-3">
            <input
              type="text"
              placeholder="Search dispute reason, order ID, or user..."
              value={disputeSearch}
              onChange={(e) => {
                setDisputeSearch(e.target.value);
                setDisputePage(1);
              }}
              className="flex-1 min-w-[220px] px-3.5 py-2 text-xs bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-xl text-[#142E24] dark:text-[#E2EBE5]"
            />
            <select
              value={disputeStatus}
              onChange={(e) => {
                setDisputeStatus(e.target.value);
                setDisputePage(1);
              }}
              className="px-3.5 py-2 text-xs font-semibold bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-xl text-[#142E24] dark:text-[#E2EBE5]"
            >
              <option value="ALL">All Statuses</option>
              <option value="OPEN">Open ({disputeCounts.open})</option>
              <option value="UNDER_REVIEW">Under Review ({disputeCounts.underReview})</option>
              <option value="RESOLVED">Resolved ({disputeCounts.resolved})</option>
              <option value="CLOSED">Closed</option>
            </select>
          </div>

          <div className="space-y-3">
            {loading && disputes.length === 0 ? (
              <div className="p-8 text-center text-xs text-gray-500 bg-white dark:bg-[#0A2218] rounded-2xl border border-[#E3EAE5] dark:border-[#163D2F]">
                Loading disputes...
              </div>
            ) : disputes.length === 0 ? (
              <div className="p-8 text-center text-xs text-gray-500 bg-white dark:bg-[#0A2218] rounded-2xl border border-[#E3EAE5] dark:border-[#163D2F]">
                No disputes match your filters.
              </div>
            ) : (
              disputes.map((d) => (
                <div
                  key={d.id}
                  className="bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          d.status === 'OPEN'
                            ? 'bg-rose-100 text-rose-700'
                            : d.status === 'UNDER_REVIEW'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-emerald-100 text-emerald-700'
                        }`}
                      >
                        {d.status}
                      </span>
                      <span className="text-xs font-bold text-[#142E24] dark:text-[#E6F0EB]">
                        {d.reason}
                      </span>
                      <span className="text-[11px] text-gray-400">
                        Order #{d.orderId.slice(0, 8)} · ETB {(d.order?.totalAmount ?? 0).toLocaleString()} ({d.order?.paymentStatus || '—'})
                      </span>
                    </div>
                    {d.description && (
                      <p className="text-xs text-gray-600 dark:text-gray-300">{d.description}</p>
                    )}
                    <p className="text-[11px] text-gray-400">
                      Raised by {d.raisedBy?.fullName} ({d.raisedBy?.role}) · {new Date(d.createdAt).toLocaleString()}
                    </p>
                    {d.resolution && (
                      <p className="text-xs text-emerald-700 dark:text-emerald-400 font-medium pt-1">
                        Resolution: {d.resolution}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <Link
                      href={`/dashboard/admin/orders?search=${encodeURIComponent(d.orderId)}`}
                      className="px-3 py-1.5 rounded-xl border border-[#E3EAE5] dark:border-[#163D2F] text-xs font-semibold text-gray-700 dark:text-gray-200 flex items-center gap-1"
                    >
                      Order <ExternalLink className="w-3 h-3" />
                    </Link>
                    <button
                      onClick={() => {
                        setDisputeModal(d);
                        setDisputeNextStatus(d.status === 'OPEN' ? 'UNDER_REVIEW' : 'RESOLVED');
                        setDisputeResolution(d.resolution || '');
                      }}
                      className="px-3.5 py-1.5 rounded-xl bg-[#027A5B] hover:bg-[#038C68] text-white text-xs font-bold cursor-pointer"
                    >
                      Investigate / Resolve
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          {disputeMeta.totalPages > 1 && (
            <div className="flex justify-end gap-2 text-xs">
              <button
                disabled={disputePage <= 1}
                onClick={() => setDisputePage((p) => p - 1)}
                className="px-3 py-1.5 rounded-lg border disabled:opacity-40 cursor-pointer"
              >
                Prev
              </button>
              <span className="py-1.5 px-2">
                Page {disputeMeta.page} / {disputeMeta.totalPages}
              </span>
              <button
                disabled={disputePage >= disputeMeta.totalPages}
                onClick={() => setDisputePage((p) => p + 1)}
                className="px-3 py-1.5 rounded-lg border disabled:opacity-40 cursor-pointer"
              >
                Next
              </button>
            </div>
          )}
        </div>
      )}

      {/* SUPPORT TICKETS PANEL */}
      {activeTab === 'tickets' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-3">
            <select
              value={ticketStatus}
              onChange={(e) => {
                setTicketStatus(e.target.value);
                setTicketPage(1);
              }}
              className="px-3.5 py-2 text-xs font-semibold bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-xl text-[#142E24] dark:text-[#E2EBE5]"
            >
              <option value="ALL">All Statuses</option>
              <option value="OPEN">Open</option>
              <option value="IN_PROGRESS">In Progress</option>
              <option value="RESOLVED">Resolved</option>
              <option value="CLOSED">Closed</option>
            </select>
            <select
              value={ticketCategory}
              onChange={(e) => {
                setTicketCategory(e.target.value);
                setTicketPage(1);
              }}
              className="px-3.5 py-2 text-xs font-semibold bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-xl text-[#142E24] dark:text-[#E2EBE5]"
            >
              <option value="ALL">All Categories</option>
              <option value="ORDER">Order</option>
              <option value="PAYMENT">Payment</option>
              <option value="DELIVERY">Delivery</option>
              <option value="ACCOUNT">Account</option>
              <option value="OTHER">Other</option>
            </select>
          </div>

          <div className="space-y-3">
            {loading && tickets.length === 0 ? (
              <div className="p-8 text-center text-xs text-gray-500 bg-white dark:bg-[#0A2218] rounded-2xl border border-[#E3EAE5] dark:border-[#163D2F]">
                Loading support tickets...
              </div>
            ) : tickets.length === 0 ? (
              <div className="p-8 text-center text-xs text-gray-500 bg-white dark:bg-[#0A2218] rounded-2xl border border-[#E3EAE5] dark:border-[#163D2F]">
                No support tickets found.
              </div>
            ) : (
              tickets.map((t) => (
                <div
                  key={t.id}
                  className="bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          t.status === 'OPEN'
                            ? 'bg-rose-100 text-rose-700'
                            : t.status === 'IN_PROGRESS'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-emerald-100 text-emerald-700'
                        }`}
                      >
                        {t.status}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-gray-100 dark:bg-[#0E261D] text-[10px] font-semibold">
                        {t.category}
                      </span>
                      <span className="text-xs font-bold text-[#142E24] dark:text-[#E6F0EB]">
                        {t.subject}
                      </span>
                    </div>
                    <p className="text-xs text-gray-600 dark:text-gray-300">{t.message}</p>
                    <p className="text-[11px] text-gray-400">
                      From {t.buyer?.fullName || 'User'} ({t.buyer?.phone || t.buyer?.email || '—'}) ·{' '}
                      {new Date(t.createdAt).toLocaleString()}
                    </p>
                    {t.reply && (
                      <p className="text-xs text-emerald-700 dark:text-emerald-400 font-medium pt-1">
                        Admin Reply: {t.reply}
                      </p>
                    )}
                  </div>

                  <button
                    onClick={() => {
                      setTicketModal(t);
                      setTicketNextStatus(t.status === 'OPEN' ? 'IN_PROGRESS' : 'RESOLVED');
                      setTicketReply(t.reply || '');
                    }}
                    className="px-3.5 py-1.5 rounded-xl bg-[#027A5B] hover:bg-[#038C68] text-white text-xs font-bold shrink-0 cursor-pointer"
                  >
                    Reply & Update
                  </button>
                </div>
              ))
            )}
          </div>

          {ticketMeta.totalPages > 1 && (
            <div className="flex justify-end gap-2 text-xs">
              <button
                disabled={ticketPage <= 1}
                onClick={() => setTicketPage((p) => p - 1)}
                className="px-3 py-1.5 rounded-lg border disabled:opacity-40 cursor-pointer"
              >
                Prev
              </button>
              <span className="py-1.5 px-2">
                Page {ticketMeta.page} / {ticketMeta.totalPages}
              </span>
              <button
                disabled={ticketPage >= ticketMeta.totalPages}
                onClick={() => setTicketPage((p) => p + 1)}
                className="px-3 py-1.5 rounded-lg border disabled:opacity-40 cursor-pointer"
              >
                Next
              </button>
            </div>
          )}
        </div>
      )}

      {/* Resolve Dispute Modal */}
      {disputeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-md bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#142E24] dark:text-[#E6F0EB]">
                Update Order Dispute
              </h3>
              <button onClick={() => setDisputeModal(null)} className="text-gray-400 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleResolveDispute} className="space-y-4 text-xs">
              <div>
                <label className="block font-bold mb-1">Dispute Status</label>
                <select
                  value={disputeNextStatus}
                  onChange={(e) => setDisputeNextStatus(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#F4F7F5] dark:bg-[#0E261D] border border-[#D4DFD9] dark:border-[#173D2F]"
                >
                  <option value="UNDER_REVIEW">Under Review</option>
                  <option value="RESOLVED">Resolved</option>
                  <option value="CLOSED">Closed</option>
                </select>
              </div>
              <div>
                <label className="block font-bold mb-1">Investigation & Resolution Notes</label>
                <textarea
                  required
                  minLength={3}
                  rows={4}
                  value={disputeResolution}
                  onChange={(e) => setDisputeResolution(e.target.value)}
                  placeholder="Record investigation findings and outcome..."
                  className="w-full px-3 py-2 rounded-xl bg-[#F4F7F5] dark:bg-[#0E261D] border border-[#D4DFD9] dark:border-[#173D2F]"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDisputeModal(null)}
                  className="px-4 py-2 rounded-xl font-semibold text-gray-600 dark:text-gray-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 rounded-xl bg-[#027A5B] hover:bg-[#038C68] text-white font-bold cursor-pointer"
                >
                  {submitting ? 'Saving...' : 'Save Resolution'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reply Support Ticket Modal */}
      {ticketModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-md bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#142E24] dark:text-[#E6F0EB]">
                Respond to Ticket
              </h3>
              <button onClick={() => setTicketModal(null)} className="text-gray-400 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleUpdateTicket} className="space-y-4 text-xs">
              <div>
                <label className="block font-bold mb-1">Ticket Status</label>
                <select
                  value={ticketNextStatus}
                  onChange={(e) => setTicketNextStatus(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#F4F7F5] dark:bg-[#0E261D] border border-[#D4DFD9] dark:border-[#173D2F]"
                >
                  <option value="OPEN">Open</option>
                  <option value="IN_PROGRESS">In Progress</option>
                  <option value="RESOLVED">Resolved</option>
                  <option value="CLOSED">Closed</option>
                </select>
              </div>
              <div>
                <label className="block font-bold mb-1">Reply to User</label>
                <textarea
                  rows={4}
                  value={ticketReply}
                  onChange={(e) => setTicketReply(e.target.value)}
                  placeholder="Write your support response..."
                  className="w-full px-3 py-2 rounded-xl bg-[#F4F7F5] dark:bg-[#0E261D] border border-[#D4DFD9] dark:border-[#173D2F]"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setTicketModal(null)}
                  className="px-4 py-2 rounded-xl font-semibold text-gray-600 dark:text-gray-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 rounded-xl bg-[#027A5B] hover:bg-[#038C68] text-white font-bold cursor-pointer"
                >
                  {submitting ? 'Saving...' : 'Update Ticket'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
