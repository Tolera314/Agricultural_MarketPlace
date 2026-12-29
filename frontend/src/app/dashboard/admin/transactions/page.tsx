import { redirect } from 'next/navigation';

/**
 * Legacy /dashboard/admin/transactions route redirects to the primary separated
 * Farmer Withdrawal Requests financial dashboard.
 */
export default function AdminTransactionsRedirectPage() {
  redirect('/dashboard/admin/transactions/withdrawals');
}
