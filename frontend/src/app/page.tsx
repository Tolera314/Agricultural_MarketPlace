'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Header, Footer } from '@/components/layout';
import { CartDrawer } from '@/components/cart/CartDrawer';
import {
  Hero,
  VerifiedFarmers,
  ShopByCategory,
  HowItWorks,
  FreshAndSeasonalProducts,
  CommunityImpact,
  ConnectAcrossCities,
  Testimonials,
  CtaBanner,
} from '@/components/landing';

import { MarketLocation, Product, PublicMarketplaceOverview } from '@/types';
import { buyerApi } from '@/lib/buyerApi';
import { useCart } from '@/context/CartContext';
import { useAutoLocation } from '@/hooks/useAutoLocation';
import { NearestFarmersPopup } from '@/components/location/NearestFarmersPopup';

export default function Home() {
  const router = useRouter();
  const { cart, addToCart, updateQuantity, removeItem, clearCart, isCartDrawerOpen, setIsCartDrawerOpen, totalCartCount } = useCart();
  const autoGeo = useAutoLocation();

  const [overview, setOverview] = useState<PublicMarketplaceOverview | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');

  useEffect(() => {
    let active = true;
    buyerApi
      .getPublicOverview()
      .then(async (res) => {
        if (!active) return;
        const payload = res?.data ?? res;
        if (!payload?.stats) return;

        // If backend returned <= 1 trending product (or legacy featured-only shape),
        // enrich cleanly from live active products so Hero displays multi-product trends.
        const currentTrends = Array.isArray(payload.trendingProducts)
          ? payload.trendingProducts
          : [];
        if (currentTrends.length <= 1) {
          try {
            const prodsRes = await buyerApi.searchProducts({ limit: 12 });
            const rawList = Array.isArray(prodsRes?.data) ? prodsRes.data : [];
            const seen = new Set<string>();
            const enriched = [];

            for (const p of rawList) {
              const name = String(p?.name || p?.title || '').trim();
              const unit = String(p?.unit || 'kg').trim();
              const price = Number(p?.pricePerUnit ?? p?.price ?? 0);
              if (name.length < 3 || !Number.isFinite(price) || price <= 0) continue;
              const bucketKey = `${name.toLowerCase()}__${unit.toLowerCase()}`;
              if (seen.has(bucketKey)) continue;
              seen.add(bucketKey);
              enriched.push({
                listingId: p.id,
                productName: name,
                categoryName: p.categoryName || 'Produce',
                unit,
                minPrice: price,
                maxPrice: price,
                avgPrice: price,
                listingsCount: 1,
                orderCount: typeof p.ordersCount === 'number' ? p.ordersCount : 0,
                trendSignal: 'Fresh Harvest',
                cityName: p.originCity || payload?.cities?.[0]?.name || 'Ethiopia',
                qualityGrade: p.qualityGrade || 'A',
                imageUrl: p.imageUrl || p.images?.[0]?.url || p.images?.[0]?.imageUrl || null,
              });
              if (enriched.length >= 6) break;
            }

            if (active && enriched.length > 0) {
              payload.trendingProducts = enriched;
              payload.featuredMarketPrice = enriched[0];
            }
          } catch {
            // Keep backend payload as-is on fallback fetch failure
          }
        }

        if (active) {
          setOverview(payload);
        }
      })
      .catch(() => {
        // Keep honest empty/unavailable state rather than substituting mock data
      })
      .finally(() => {
        if (active) setOverviewLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const currentLocation: MarketLocation | null = overview?.cities?.[0]
    ? {
        id: overview.cities[0].id,
        name: overview.cities[0].name,
        region: overview.cities[0].region,
        state: overview.cities[0].region,
        lat: overview.cities[0].latitude,
        lng: overview.cities[0].longitude,
        radiusMiles: 30,
        activeFarmersCount: overview.cities[0].activeFarmersCount,
        hubName: `${overview.cities[0].name} Hub`,
      }
    : null;

  // Smooth scroll helper
  const handleScrollTo = (sectionId: string) => {
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  };

  // Cart action
  const handleAddToCart = (product: Product, quantity = 1) => {
    addToCart(product, quantity);
  };

  return (
    <div className="min-h-screen bg-[#FAF8F5] dark:bg-[#0B1512] text-[#252B26] dark:text-[#E8F7EE] flex flex-col font-sans transition-colors duration-200">
      {/* 1. Header (Navbar + Theme Toggle + Cart Trigger) */}
      <Header
        cartCount={totalCartCount}
        onOpenCart={() => setIsCartDrawerOpen(true)}
        onScrollTo={handleScrollTo}
      />

      {/* Spacer + subtle breathing gap between fixed navbar and Hero section */}
      <div className="h-20 sm:h-24 shrink-0" aria-hidden="true" />

      <main className="flex-1">
        {/* 2. Hero Section */}
        <Hero
          currentLocation={currentLocation}
          featuredMarketPrice={overview?.featuredMarketPrice ?? null}
          trendingProducts={overview?.trendingProducts ?? []}
          overviewLoading={overviewLoading}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          onSelectSuggestion={(sug) => {
            setSearchQuery(sug);
            handleScrollTo('products');
          }}
          onExploreClick={() => handleScrollTo('products')}
          onStartSellingClick={() => handleScrollTo('cta')}
        />

        {/* 3. Verified Farmers Directory Preview + Search / Near Me */}
        <VerifiedFarmers
          cities={overview?.cities ?? []}
          userCoords={autoGeo.coords}
          onRequestLocation={autoGeo.requestAndEnableLocation}
        />

        {/* 4. Shop by Category */}
        <ShopByCategory
          selectedCategory={selectedCategory}
          onSelectCategory={(cat) => {
            setSelectedCategory(cat);
            handleScrollTo('products');
          }}
        />

        {/* 4. How It Works: Simple Steps */}
        <HowItWorks
          onExploreProducts={() => handleScrollTo('products')}
        />

        {/* 5. Fresh & Seasonal Products */}
        <FreshAndSeasonalProducts
          searchQuery={searchQuery}
          selectedCategory={selectedCategory}
          userCoords={autoGeo.coords}
          onClearFilters={() => {
            setSearchQuery('');
            setSelectedCategory('all');
          }}
          onAddToCart={(prod) => handleAddToCart(prod, 1)}
        />

        {/* 6. Community Impact: Real database platform counts */}
        <CommunityImpact
          stats={overview?.stats ?? null}
          cities={overview?.cities ?? []}
          loading={overviewLoading}
          onLearnMore={() => router.push('/about')}
        />

        {/* 7. Connect Across Cities (Intercity Trade & Bulk Logistics) */}
        <ConnectAcrossCities
          onLearnMore={() => router.push('/about#trust')}
          onBrowseBulk={() => router.push('/products')}
          onJoinTransport={() => router.push('/dashboard/worker')}
        />

        {/* 8. Testimonials (Real DB reviews) */}
        <Testimonials
          testimonials={overview?.testimonials ?? []}
          loading={overviewLoading}
        />

        {/* 9. Call to Action Banner */}
        <CtaBanner
          onGetStarted={() => router.push('/signup')}
          onLearnMore={() => router.push('/about')}
        />
      </main>

      {/* 10. Footer (Lucide Contact Icons) */}
      <Footer
        onScrollTo={handleScrollTo}
      />

      {/* 11. Cart Drawer */}
      <CartDrawer
        isOpen={isCartDrawerOpen}
        onClose={() => setIsCartDrawerOpen(false)}
        items={cart}
        currentLocation={currentLocation}
        onUpdateQuantity={updateQuantity}
        onRemoveItem={removeItem}
        onClearCart={clearCart}
      />

      {/* 12. Auto Location Check & Nearest Farmers Popup */}
      <NearestFarmersPopup
        coords={autoGeo.coords}
        status={autoGeo.status}
        permissionState={autoGeo.permissionState}
        error={autoGeo.error}
        enablePromptOpen={autoGeo.enablePromptOpen}
        nearestPopupOpen={autoGeo.nearestPopupOpen}
        onEnableLocation={() => void autoGeo.requestAndEnableLocation()}
        onDismissEnablePrompt={autoGeo.dismissEnablePrompt}
        onCloseNearestPopup={autoGeo.closeNearestPopup}
        onBrowseNearestProducts={() => handleScrollTo('products')}
      />
    </div>
  );
}
