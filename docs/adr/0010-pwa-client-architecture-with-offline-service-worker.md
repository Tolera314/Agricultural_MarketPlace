# ADR-010: Progressive Web Application Client Architecture with Service Worker Offline Caching

- **ADR Identification Number:** ADR-010
- **Title:** PWA Architecture with Service Worker Cache-First Fallback for Low-Bandwidth Agricultural Operations
- **Status:** Accepted (Implemented)
- **Date:** 2026-11-01
- **Implementation Status:** Fully Implemented and Verified in Production Baseline

## 1. Context
Smallholder farmers in rural Ethiopia and mobile delivery drivers in transit frequently experience intermittent cellular connectivity, unexpected network dropouts, and high data roaming costs. Developing, maintaining, and publishing native mobile applications across Google Play Store and Apple App Store entails multi-platform codebases, app-store review delays, and substantial ongoing engineering overhead for a single development team.

## 2. Problem
How can AgriMarket Direct deliver a native-like mobile app experience with offline resilience and instant home-screen installation while maintaining a single, unified TypeScript codebase?

## 3. Decision Drivers
- High frequency of transient network disconnections in rural farming zones.
- Need for delivery drivers to view active delivery job addresses and offline order details even when passing through cellular dead zones.
- Single development team: Maintaining separate React Native or Flutter codebases is resource-prohibitive.
- Seamless installation: Users should be able to install the app directly from the browser without app store account barriers.

## 4. Quality Attributes
- **Portability & Compatibility (ISO/IEC 25010):** Operates seamlessly across any modern Android, iOS, or desktop browser.
- **Usability:** Fast load times, responsive mobile-first UI, full-screen standalone display mode.
- **Reliability:** Graceful offline degradation via service worker cache-first strategy.

## 5. Alternatives Considered
1. **Traditional Responsive Web Application (No PWA):** Standard server-rendered Next.js pages without service workers or offline manifests.
2. **Native Cross-Platform Mobile Apps (React Native / Flutter):** Building dedicated iOS and Android native apps alongside the web frontend.
3. **Progressive Web Application with Service Worker (Selected):** Enhancing the Next.js frontend with a custom Service Worker (`sw.js`), Web App Manifest (`manifest.webmanifest`), cache-first caching strategy for static assets and application shell, background sync hooks, and a dedicated offline fallback page (`offline/page.tsx`).

## 6. Advantages and Disadvantages of Alternatives
- **Traditional Responsive Web App:**
  - *Pros:* Easiest to develop.
  - *Cons:* Complete screen failure ("No internet" dinosaur screen) during rural cellular dropouts; cannot be installed to home screen; requires constant data usage.
- **Native Cross-Platform Apps:**
  - *Pros:* Full native OS API access; background geolocation tracking.
  - *Cons:* Triples maintenance overhead; app store approval friction; requires users to download 40MB+ APKs over slow connections.
- **Progressive Web Application (PWA):**
  - *Pros:* Single unified React/Next.js codebase; zero installation friction (<1MB footprint); instant updates without app store review; service worker caches core UI and displays custom offline dashboard during connectivity loss.
  - *Cons:* Limited background execution on iOS Safari compared to native applications.

## 7. Selected Decision
We selected the **Progressive Web Application (PWA) Architecture**. We integrated a custom Service Worker in `frontend/public/sw.js`, configured a Web App Manifest in `frontend/public/manifest.webmanifest`, implemented an install prompt banner (`PwaInstallPrompt.tsx`), and provided an offline fallback screen (`frontend/src/app/offline/page.tsx`).

## 8. Decision Justification
PWA provides the optimal trade-off for emerging agricultural markets: it delivers near-native performance, offline survivability, and zero-friction installation while allowing the team to concentrate 100% of engineering effort on a single Next.js codebase.

## 9. Positive Consequences
- Delivery workers can inspect cached job manifests and customer phone numbers even in dead zones.
- Rapid page loads on repeat visits due to cache-first asset caching.
- Home screen installation icon gives users one-tap access without app store friction.

## 10. Negative Consequences and Trade-offs
- Cache invalidation must be handled carefully when releasing major frontend updates to prevent stale JavaScript execution.

## 11. Implementation Status
Fully implemented.
- Service Worker: `frontend/public/sw.js`
- Web Manifest: `frontend/public/manifest.webmanifest`
- Offline Route: `frontend/src/app/offline/page.tsx`
- Registration Component: `frontend/src/components/pwa/PwaRegistrar.tsx`, `frontend/src/components/pwa/PwaInstallPrompt.tsx`

## 12. Supporting Evidence
- `frontend/public/sw.js`: Service worker lifecycle event listeners (`install`, `activate`, `fetch`) and cache versioning.
- `frontend/public/manifest.webmanifest`: Configuration with `display: standalone`, icons, and theme colors.

## 13. Related Components and Requirements
- Components: PwaRegistrar, PwaInstallPrompt, OfflinePage, MobileBottomNav.
- Requirements: Section 3 and 10 of `AgriMarket Software Requirements Specification (SRS)` (Mobile Optimization and Offline Accessibility).

## 14. Related ADRs
- ADR-001: Modular Monolithic Architecture Pattern
- ADR-006: Decentralized Media Pipeline with Cloudinary
