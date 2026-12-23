'use client';

import { useEffect } from 'react';

export function PwaRegistrar() {
  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
      return;
    }

    const isLocalHost =
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1' ||
      window.location.hostname === '[::1]';
    const shouldDisableSw = process.env.NODE_ENV !== 'production' || isLocalHost;

    const cleanupServiceWorkers = async () => {
      try {
        const registrations = await navigator.serviceWorker.getRegistrations();
        await Promise.all(registrations.map((reg) => reg.unregister()));
        if ('caches' in window) {
          const cacheKeys = await caches.keys();
          await Promise.all(
            cacheKeys
              .filter((k) => k.startsWith('agrimarket-'))
              .map((k) => caches.delete(k))
          );
        }
      } catch {
        // Ignore cleanup failures
      }
    };

    if (shouldDisableSw) {
      void cleanupServiceWorkers();
      return;
    }

    const registerSW = async () => {
      try {
        const registration = await navigator.serviceWorker.register('/sw.js', {
          scope: '/',
          updateViaCache: 'none',
        });

        registration.addEventListener('updatefound', () => {
          const newWorker = registration.installing;
          if (newWorker) {
            newWorker.addEventListener('statechange', () => {
              if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
                console.log('AgriMarket update available. Reloading for fresh experience.');
              }
            });
          }
        });
      } catch (err) {
        console.warn('AgriMarket ServiceWorker registration failed:', err);
      }
    };

    if (document.readyState === 'complete') {
      void registerSW();
    } else {
      const handleLoad = () => {
        void registerSW();
      };
      window.addEventListener('load', handleLoad);
      return () => window.removeEventListener('load', handleLoad);
    }
  }, []);

  return null;
}
