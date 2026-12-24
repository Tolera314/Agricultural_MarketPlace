import type { Metadata, Viewport } from 'next';
import './globals.css';
import { ThemeProvider } from '@/context/ThemeContext';
import { AuthProvider } from '@/context/AuthContext';
import { CartProvider } from '@/context/CartContext';
import { LanguageProvider } from '@/context/LanguageContext';
import { PwaRegistrar } from '@/components/pwa/PwaRegistrar';
import { PwaInstallPrompt } from '@/components/pwa/PwaInstallPrompt';
import { LazyChatbotWidget } from '@/components/chatbot/LazyChatbotWidget';

export const metadata: Metadata = {
  title: 'AgriMarket — Location-Based Agricultural Marketplace',
  description:
    'Discover fresh agricultural products, buy directly from verified local farmers, and enjoy reliable community delivery from farm to doorstep.',
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'AgriMarket',
  },
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: 'any' },
      { url: '/icons/icon-192.png', type: 'image/png', sizes: '192x192' },
      { url: '/icons/icon-512.png', type: 'image/png', sizes: '512x512' },
    ],
    apple: [{ url: '/icons/apple-touch-icon.png', sizes: '180x180' }],
  },
  openGraph: {
    title: 'AgriMarket — Location-Based Agricultural Marketplace',
    description:
      'Discover fresh agricultural products, buy directly from verified local farmers, and enjoy reliable community delivery from farm to doorstep.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'AgriMarket — Location-Based Agricultural Marketplace',
    description:
      'Discover fresh agricultural products, buy directly from verified local farmers, and enjoy reliable community delivery from farm to doorstep.',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#071912' },
    { media: '(prefers-color-scheme: dark)', color: '#071912' },
  ],
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      data-scroll-behavior="smooth"
    >
      <head>
        <link rel="manifest" href="/manifest.webmanifest" />
        <link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />
        <script
          dangerouslySetInnerHTML={{
            __html: `
              try {
                const stored = localStorage.getItem('agrimarket-theme');
                if (stored === 'dark' || (!stored && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
                  document.documentElement.classList.add('dark');
                } else {
                  document.documentElement.classList.remove('dark');
                }
                const storedLang = localStorage.getItem('agrimarket_lang');
                if (storedLang === 'am' || storedLang === 'om' || storedLang === 'en') {
                  document.documentElement.lang = storedLang;
                }
              } catch (e) {}
            `,
          }}
        />
      </head>
      <body className="antialiased selection:bg-emerald-500/20 selection:text-emerald-800 dark:selection:text-emerald-300">
        <ThemeProvider>
          <AuthProvider>
            <LanguageProvider>
              <CartProvider>
                <PwaRegistrar />
                <PwaInstallPrompt />
                {children}
                <LazyChatbotWidget />
              </CartProvider>
            </LanguageProvider>
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
