import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Privacy Policy — AgriMarket',
  description:
    'How AgriMarket collects, uses, shares, and protects personal information for farmers, buyers, delivery workers, and administrators in Ethiopia, including GPS location sharing, KYC verification documents, Chapa payments, and your data rights.',
};

export default function PrivacyLayout({ children }: { children: React.ReactNode }) {
  return children;
}
