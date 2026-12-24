import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Terms of Service — AgriMarket',
  description:
    'The rules governing use of the AgriMarket agricultural marketplace: registration and verification, farmer and buyer obligations, orders and payments in Ethiopian Birr, Chapa and cash-on-delivery, commissions and payouts, deliveries and proof of delivery, cancellations, refunds, disputes, and account actions.',
};

export default function TermsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
