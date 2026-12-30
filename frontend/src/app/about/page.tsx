'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Eye,
  Globe,
  Lightbulb,
  MapPin,
  Scale,
  ShieldCheck,
  ShoppingBag,
  Sprout,
  Target,
  TrendingUp,
  Truck,
  UserRound,
  Users,
} from 'lucide-react';
import { Header, Footer } from '@/components/layout';
import { Testimonials } from '@/components/landing';
import { CartDrawer } from '@/components/cart/CartDrawer';
import { useCart } from '@/context/CartContext';
import { buyerApi } from '@/lib/buyerApi';
import { getApiBaseUrl } from '@/lib/apiConfig';
import { MarketLocation, PublicMarketplaceOverview } from '@/types';

const CORE_VALUES = [
  {
    title: 'Transparency',
    description:
      'Encouraging fair and transparent transactions between farmers and buyers.',
    icon: Scale,
  },
  {
    title: 'Accessibility',
    description:
      'Making agricultural markets easier to reach through technology.',
    icon: Globe,
  },
  {
    title: 'Trust',
    description:
      'Promoting accountability through user verification, ratings and reviews.',
    icon: ShieldCheck,
  },
  {
    title: 'Innovation',
    description:
      'Using digital solutions to improve agricultural trading and delivery.',
    icon: Lightbulb,
  },
  {
    title: 'Empowerment',
    description:
      'Creating opportunities for farmers to reach customers directly.',
    icon: Sprout,
  },
];

interface TeamMember {
  id?: string;
  name: string;
  role: string;
  responsibility: string;
  photoUrl?: string;
}

interface DynamicAboutContent {
  headline?: string;
  description?: string;
  mission?: string;
  vision?: string;
  heroImageUrl?: string | null;
  teamMembers?: Array<{
    id: string;
    name: string;
    title: string;
    imageUrl?: string | null;
    bio?: string | null;
    order?: number;
  }>;
}

export default function AboutPage() {
  const {
    cart,
    updateQuantity,
    removeItem,
    clearCart,
    isCartDrawerOpen,
    setIsCartDrawerOpen,
    totalCartCount,
  } = useCart();

  const [overview, setOverview] = useState<PublicMarketplaceOverview | null>(null);
  const [aboutContent, setAboutContent] = useState<DynamicAboutContent | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const aboutReq = fetch(`${getApiBaseUrl()}/api/superadmin/about`, { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!active || !json) return;
        const payload = json?.data ?? json;
        if (payload && typeof payload === 'object') {
          setAboutContent(payload);
        }
      })
      .catch(() => {
        // Non-blocking fallback to default copy if about endpoint is temporarily unavailable
      });

    const overviewReq = buyerApi
      .getPublicOverview()
      .then((res) => {
        if (!active) return;
        const payload = res?.data ?? res;
        if (payload?.stats) {
          setOverview(payload);
        }
      })
      .catch(() => {
        // Leave overview null on error so honest fallback displays without mock data
      });

    Promise.allSettled([aboutReq, overviewReq]).finally(() => {
      if (active) setLoading(false);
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

  const teamMembers: TeamMember[] = (aboutContent?.teamMembers || [])
    .slice()
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    .map((m) => ({
      id: m.id,
      name: m.name,
      role: m.title,
      responsibility: m.bio || 'AgriMarket Engineering & Product Team',
      photoUrl: m.imageUrl || undefined,
    }));

  const stats = overview?.stats ?? null;
  const cities = overview?.cities ?? [];
  const trends =
    overview?.trendingProducts && overview.trendingProducts.length > 0
      ? overview.trendingProducts
      : overview?.featuredMarketPrice
      ? [overview.featuredMarketPrice]
      : [];

  return (
    <div className="min-h-screen bg-[#FAF8F5] dark:bg-[#0B1512] text-[#252B26] dark:text-[#E8F7EE] flex flex-col font-sans transition-colors duration-200">
      <Header cartCount={totalCartCount} onOpenCart={() => setIsCartDrawerOpen(true)} />
      <div className="h-16 sm:h-20 shrink-0" aria-hidden="true" />

      <main className="flex-1">
        {/* Hero / About AgriMarket */}
        <section id="about-hero" className="py-12 sm:py-16 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto">
          <div className="rounded-3xl bg-white dark:bg-[#11221C] border border-[#D5E3DB] dark:border-[#1E3A2F] p-6 sm:p-10 lg:p-14 shadow-sm">
            <div className={aboutContent?.heroImageUrl ? 'grid grid-cols-1 lg:grid-cols-12 gap-8 items-center' : ''}>
              <div className={aboutContent?.heroImageUrl ? 'lg:col-span-7' : ''}>
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#E8F5E9] dark:bg-[#163327] text-[#075C3B] dark:text-[#34D399] text-xs font-bold tracking-wide mb-4 border border-emerald-200/60 dark:border-emerald-800/40">
                  <Sprout className="w-3.5 h-3.5" />
                  <span>About AgriMarket</span>
                </div>

                <h1 className="text-2xl sm:text-4xl lg:text-5xl font-extrabold text-[#11382B] dark:text-[#F3FAF6] tracking-tight leading-tight max-w-4xl">
                  Connecting Farmers Directly to Markets
                </h1>

                <p className="mt-4 text-sm sm:text-base lg:text-lg text-[#4A675B] dark:text-[#A7BFB2] max-w-3xl leading-relaxed">
                  AgriMarket is an agricultural marketplace designed to connect farmers directly with buyers, making agricultural trade more accessible, transparent and efficient across Ethiopia.
                </p>

                <div className="mt-7 flex flex-wrap items-center gap-3">
                  <Link
                    href="/products"
                    prefetch={false}
                    className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-[#075C3B] hover:bg-[#05462D] dark:bg-[#10B981] dark:hover:bg-[#059669] text-white text-xs sm:text-sm font-bold shadow-sm transition-colors"
                  >
                    <span>Explore Marketplace</span>
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                  <Link
                    href="/signup"
                    prefetch={false}
                    className="inline-flex items-center gap-2 px-6 py-3 rounded-full border border-[#075C3B]/30 dark:border-[#10B981]/50 text-[#075C3B] dark:text-[#34D399] hover:bg-emerald-50 dark:hover:bg-[#18352A] text-xs sm:text-sm font-bold transition-colors"
                  >
                    <span>Create Free Account</span>
                  </Link>
                </div>
              </div>

              {aboutContent?.heroImageUrl && (
                <div className="lg:col-span-5">
                  <div className="rounded-2xl overflow-hidden border border-[#D5E3DB] dark:border-[#1E3A2F] shadow-md aspect-4/3 bg-[#EEF4F0] dark:bg-[#0B1B15]">
                    <img
                      src={aboutContent.heroImageUrl}
                      alt={aboutContent.headline || 'AgriMarket Ethiopia'}
                      className="w-full h-full object-cover"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* 1. Our Story */}
        <section id="our-story" className="py-8 sm:py-12 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto scroll-mt-24">
          <div className="rounded-3xl bg-white dark:bg-[#11221C] border border-[#E2EAE5] dark:border-[#1E3A2F] p-6 sm:p-10 shadow-sm">
            <div className="mb-5">
              <span className="text-xs font-bold uppercase tracking-wider text-[#075C3B] dark:text-[#34D399]">
                Why AgriMarket Exists
              </span>
              <h2 className="mt-1 text-xl sm:text-3xl font-extrabold text-[#11382B] dark:text-[#E8F7EE]">
                Our Story
              </h2>
            </div>

            <div className="space-y-4 text-sm sm:text-base text-[#4A675B] dark:text-[#A7BFB2] leading-relaxed max-w-4xl">
              <p>
                AgriMarket is an agricultural marketplace designed to connect farmers directly with buyers, making agricultural trade more accessible, transparent and efficient across Ethiopia. We aim to reduce unnecessary intermediaries, create better market opportunities for farmers, and make fresh agricultural products easier for customers to discover and purchase.
              </p>
              <p>
                Through our digital platform, farmers can showcase their products, manage listings, set their own prices and connect with nearby customers. Buyers can explore available agricultural products, discover nearby farmers, place orders and arrange convenient deliveries. Our platform also integrates delivery services to help connect agricultural producers with customers across different locations.
              </p>
              <p>
                We believe technology can play an important role in strengthening Ethiopia&apos;s agricultural value chain by improving market access, encouraging direct trade and building trust between farmers and consumers.
              </p>
            </div>
          </div>
        </section>

        {/* 2. Mission & Vision */}
        <section id="mission" className="py-8 sm:py-12 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto scroll-mt-24">
          <div className="mb-6">
            <span className="text-xs font-bold uppercase tracking-wider text-[#075C3B] dark:text-[#34D399]">
              What We Want to Achieve
            </span>
            <h2 className="mt-1 text-xl sm:text-3xl font-extrabold text-[#11382B] dark:text-[#E8F7EE]">
              Mission &amp; Vision
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="p-6 sm:p-8 rounded-3xl bg-white dark:bg-[#11221C] border border-[#E2EAE5] dark:border-[#1E3A2F] shadow-sm space-y-3">
              <div className="w-11 h-11 rounded-2xl bg-[#E8F5E9] dark:bg-[#18352A] flex items-center justify-center text-[#075C3B] dark:text-[#10B981]">
                <Target className="w-5 h-5" />
              </div>
              <h3 className="text-lg sm:text-xl font-extrabold text-[#11382B] dark:text-white">
                Our Mission
              </h3>
              <p className="text-sm sm:text-base text-[#4A675B] dark:text-[#A7BFB2] leading-relaxed">
                {aboutContent?.mission?.trim() ||
                  'To empower Ethiopian farmers through direct market access while providing buyers with a convenient, transparent and reliable way to purchase agricultural products.'}
              </p>
            </div>

            <div className="p-6 sm:p-8 rounded-3xl bg-[#0A3828] dark:bg-[#081E16] border border-[#144F3A] dark:border-[#1E3A2F] shadow-sm space-y-3 text-white">
              <div className="w-11 h-11 rounded-2xl bg-white/10 flex items-center justify-center text-[#34D399]">
                <Eye className="w-5 h-5" />
              </div>
              <h3 className="text-lg sm:text-xl font-extrabold text-white">
                Our Vision
              </h3>
              <p className="text-sm sm:text-base text-[#C8E6C9] leading-relaxed">
                {aboutContent?.vision?.trim() ||
                  'To become a trusted digital agricultural marketplace in Ethiopia, contributing to a more connected, accessible and sustainable agricultural trading ecosystem.'}
              </p>
            </div>
          </div>
        </section>

        {/* 3. Our Values */}
        <section id="values" className="py-8 sm:py-12 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto scroll-mt-24">
          <div className="mb-6">
            <span className="text-xs font-bold uppercase tracking-wider text-[#075C3B] dark:text-[#34D399]">
              What Guides the Platform
            </span>
            <h2 className="mt-1 text-xl sm:text-3xl font-extrabold text-[#11382B] dark:text-[#E8F7EE]">
              Our Core Values
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            {CORE_VALUES.map((value) => {
              const Icon = value.icon;
              return (
                <div
                  key={value.title}
                  className="p-5 rounded-2xl bg-white dark:bg-[#11221C] border border-[#E2EAE5] dark:border-[#1E3A2F] space-y-3 shadow-2xs"
                >
                  <div className="w-10 h-10 rounded-xl bg-[#E8F5E9] dark:bg-[#18352A] flex items-center justify-center text-[#075C3B] dark:text-[#10B981]">
                    <Icon className="w-5 h-5" />
                  </div>
                  <h3 className="text-sm sm:text-base font-bold text-[#11382B] dark:text-white">
                    {value.title}
                  </h3>
                  <p className="text-xs sm:text-sm text-[#527063] dark:text-[#88A89A] leading-relaxed">
                    {value.description}
                  </p>
                </div>
              );
            })}
          </div>
        </section>

        {/* 4. Meet Our Team */}
        <section id="team" className="py-8 sm:py-12 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto scroll-mt-24">
          <div className="mb-7 max-w-3xl">
            <span className="text-xs font-bold uppercase tracking-wider text-[#075C3B] dark:text-[#34D399]">
              Our Team
            </span>
            <h2 className="mt-1 text-xl sm:text-3xl font-extrabold text-[#11382B] dark:text-[#E8F7EE]">
              {aboutContent?.headline?.trim() || 'Meet Our Team'}
            </h2>
            <p className="mt-3 text-sm sm:text-base text-[#4A675B] dark:text-[#A7BFB2] leading-relaxed">
              {aboutContent?.description?.trim() ||
                'AgriMarket is developed collaboratively to address real challenges in agricultural marketing through technology, connecting farmers, buyers, and verified logistics partners across Ethiopia.'}
            </p>
            <div className="mt-4 inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-[#E8F5E9] dark:bg-[#163327] text-[#075C3B] dark:text-[#34D399] text-xs sm:text-sm font-bold border border-emerald-200/60 dark:border-emerald-800/40">
              <span>Built for Farmers, Buyers &amp; Transparent Agricultural Trade</span>
            </div>
          </div>

          {teamMembers.length > 0 ? (
            <div className="flex flex-wrap justify-center gap-5">
              {teamMembers.map((member) => (
                <div
                  key={member.id || member.name}
                  className="w-full sm:w-[calc(50%-0.625rem)] lg:w-[calc(33.333%-0.834rem)] p-6 rounded-2xl bg-white dark:bg-[#11221C] border border-[#E2EAE5] dark:border-[#1E3A2F] flex flex-col items-center text-center shadow-2xs"
                >
                  {member.photoUrl ? (
                    <img
                      src={member.photoUrl}
                      alt={member.name}
                      className="w-20 h-20 rounded-full object-cover border-2 border-[#E8F5E9] dark:border-[#1E3A2F] mb-4"
                    />
                  ) : (
                    <div
                      className="w-20 h-20 rounded-full bg-[#E8F5E9] dark:bg-[#18352A] border-2 border-dashed border-[#075C3B]/30 dark:border-[#34D399]/40 flex items-center justify-center text-[#075C3B] dark:text-[#34D399] mb-4"
                      aria-hidden="true"
                    >
                      <UserRound className="w-9 h-9" />
                    </div>
                  )}
                  <h3 className="text-base font-bold text-[#11382B] dark:text-white">
                    {member.name}
                  </h3>
                  <p className="text-xs font-semibold text-[#075C3B] dark:text-[#34D399] mt-0.5">
                    {member.role}
                  </p>
                  <p className="mt-2.5 text-xs sm:text-sm text-[#527063] dark:text-[#88A89A] leading-relaxed">
                    {member.responsibility}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <div className="p-6 rounded-2xl bg-white dark:bg-[#11221C] border border-[#E2EAE5] dark:border-[#1E3A2F] text-sm text-[#527063] dark:text-[#88A89A]">
              Leadership profiles are managed dynamically via the platform CMS and appear here once published.
            </div>
          )}
        </section>

        {/* Measurable Impact & Regional Reach */}
        <section id="impact" className="py-8 sm:py-12 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto scroll-mt-24">
          <div className="mb-6">
            <h2 className="text-xl sm:text-3xl font-extrabold text-[#11382B] dark:text-[#E8F7EE]">
              Measured Platform Impact
            </h2>
            <p className="mt-1.5 text-xs sm:text-base text-[#4A675B] dark:text-[#88A89A]">
              Live platform indicators computed directly from active producer accounts, regional hubs, and verified deliveries.
            </p>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-5 rounded-2xl bg-white dark:bg-[#11221C] border border-[#E2EAE5] dark:border-[#1E3A2F]">
              <div className="w-10 h-10 rounded-xl bg-[#E8F5E9] dark:bg-[#18352A] flex items-center justify-center text-[#075C3B] dark:text-[#10B981] mb-3">
                <Users className="w-5 h-5" />
              </div>
              <div className="text-2xl font-extrabold text-[#11382B] dark:text-white">
                {stats ? stats.verifiedFarmersCount.toLocaleString() : loading ? '...' : '—'}
              </div>
              <div className="text-xs font-semibold text-[#527063] dark:text-[#88A89A] mt-1">
                Verified Farmers
              </div>
            </div>

            <div className="p-5 rounded-2xl bg-white dark:bg-[#11221C] border border-[#E2EAE5] dark:border-[#1E3A2F]">
              <div className="w-10 h-10 rounded-xl bg-[#E8F5E9] dark:bg-[#18352A] flex items-center justify-center text-[#075C3B] dark:text-[#10B981] mb-3">
                <ShoppingBag className="w-5 h-5" />
              </div>
              <div className="text-2xl font-extrabold text-[#11382B] dark:text-white">
                {stats ? stats.activeBuyersCount.toLocaleString() : loading ? '...' : '—'}
              </div>
              <div className="text-xs font-semibold text-[#527063] dark:text-[#88A89A] mt-1">
                Registered Buyers
              </div>
            </div>

            <div className="p-5 rounded-2xl bg-white dark:bg-[#11221C] border border-[#E2EAE5] dark:border-[#1E3A2F]">
              <div className="w-10 h-10 rounded-xl bg-[#E8F5E9] dark:bg-[#18352A] flex items-center justify-center text-[#075C3B] dark:text-[#10B981] mb-3">
                <Building2 className="w-5 h-5" />
              </div>
              <div className="text-2xl font-extrabold text-[#11382B] dark:text-white">
                {stats ? stats.activeCitiesCount.toLocaleString() : loading ? '...' : '—'}
              </div>
              <div className="text-xs font-semibold text-[#527063] dark:text-[#88A89A] mt-1">
                Active Cities &amp; Hubs
              </div>
            </div>

            <div className="p-5 rounded-2xl bg-white dark:bg-[#11221C] border border-[#E2EAE5] dark:border-[#1E3A2F]">
              <div className="w-10 h-10 rounded-xl bg-[#E8F5E9] dark:bg-[#18352A] flex items-center justify-center text-[#075C3B] dark:text-[#10B981] mb-3">
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <div className="text-2xl font-extrabold text-[#11382B] dark:text-white">
                {stats
                  ? stats.deliverySuccessRatePct !== null
                    ? `${stats.deliverySuccessRatePct}%`
                    : stats.totalProductsCount.toLocaleString()
                  : loading
                  ? '...'
                  : '—'}
              </div>
              <div className="text-xs font-semibold text-[#527063] dark:text-[#88A89A] mt-1">
                {stats?.deliverySuccessRatePct !== null && stats?.deliverySuccessRatePct !== undefined
                  ? 'Delivery Success Rate'
                  : 'Active Produce Listings'}
              </div>
            </div>
          </div>

          {cities.length > 0 && (
            <div className="mt-6 rounded-2xl bg-white dark:bg-[#11221C] border border-[#E2EAE5] dark:border-[#1E3A2F] p-5 sm:p-6">
              <h3 className="text-sm sm:text-base font-bold text-[#11382B] dark:text-white mb-4">
                Connected Ethiopian Agricultural Hubs
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {cities.map((c) => (
                  <div
                    key={c.id}
                    className="flex items-center justify-between p-3.5 rounded-xl bg-[#FAF8F5] dark:bg-[#0B1512] border border-[#E2EAE5] dark:border-[#1E3A2F]"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <MapPin className="w-4 h-4 text-[#075C3B] dark:text-[#10B981] shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[#11382B] dark:text-white truncate">{c.name}</div>
                        <div className="text-[11px] text-[#638275] dark:text-[#88A89A] truncate">{c.region}</div>
                      </div>
                    </div>
                    <span className="text-xs font-bold text-[#075C3B] dark:text-[#34D399] shrink-0">
                      {c.activeFarmersCount} verified
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {trends.length > 0 && (
            <div className="mt-6 rounded-2xl bg-white dark:bg-[#11221C] border border-[#E2EAE5] dark:border-[#1E3A2F] p-5 sm:p-6">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-sm sm:text-base font-bold text-[#11382B] dark:text-white flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-[#075C3B] dark:text-[#10B981]" />
                  <span>Live Trending Produce Snapshot</span>
                </h3>
                <Link
                  href="/products"
                  prefetch={false}
                  className="text-xs font-bold text-[#075C3B] dark:text-[#10B981] hover:underline"
                >
                  Browse All →
                </Link>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {trends.map((item) => (
                  <Link
                    key={item.listingId}
                    href={`/products/${item.listingId}`}
                    prefetch={false}
                    className="p-3.5 rounded-xl bg-[#FAF8F5] dark:bg-[#0B1512] border border-[#E2EAE5] dark:border-[#1E3A2F] hover:border-[#075C3B] dark:hover:border-[#10B981] transition-colors flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold text-[#11382B] dark:text-white truncate">
                        {item.productName}
                      </div>
                      <div className="text-[11px] text-[#638275] dark:text-[#88A89A] truncate">
                        {item.cityName} · {item.listingsCount} active
                      </div>
                    </div>
                    <div className="text-xs font-extrabold text-[#075C3B] dark:text-[#34D399] whitespace-nowrap">
                      ETB {item.minPrice.toLocaleString()}
                      {item.maxPrice > item.minPrice ? `–${item.maxPrice.toLocaleString()}` : ''} /{item.unit}
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* How AgriMarket Works for Everyone */}
        <section id="how-we-work" className="py-8 sm:py-12 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto">
          <div className="mb-6">
            <h2 className="text-xl sm:text-3xl font-extrabold text-[#11382B] dark:text-[#E8F7EE]">
              How AgriMarket Serves Every Participant
            </h2>
            <p className="mt-1.5 text-xs sm:text-base text-[#4A675B] dark:text-[#88A89A]">
              One unified system connecting local farm supply, transparent pricing, and verified delivery.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div className="p-6 rounded-2xl bg-white dark:bg-[#11221C] border border-[#E2EAE5] dark:border-[#1E3A2F] space-y-3">
              <div className="w-10 h-10 rounded-xl bg-[#E8F5E9] dark:bg-[#18352A] flex items-center justify-center text-[#075C3B] dark:text-[#10B981]">
                <Sprout className="w-5 h-5" />
              </div>
              <h3 className="text-base font-bold text-[#11382B] dark:text-white">Verified Farmers</h3>
              <p className="text-xs sm:text-sm text-[#527063] dark:text-[#88A89A] leading-relaxed">
                Approved farmers publish real-time crop inventories, pin their exact pickup farms, share daily farm activity posts, and build public customer trust through verified delivery ratings.
              </p>
            </div>

            <div className="p-6 rounded-2xl bg-white dark:bg-[#11221C] border border-[#E2EAE5] dark:border-[#1E3A2F] space-y-3">
              <div className="w-10 h-10 rounded-xl bg-[#E8F5E9] dark:bg-[#18352A] flex items-center justify-center text-[#075C3B] dark:text-[#10B981]">
                <ShoppingBag className="w-5 h-5" />
              </div>
              <h3 className="text-base font-bold text-[#11382B] dark:text-white">Buyers &amp; Food Businesses</h3>
              <p className="text-xs sm:text-sm text-[#527063] dark:text-[#88A89A] leading-relaxed">
                Households and wholesale buyers discover nearby harvests by GPS radius, compare transparent market prices, pay securely via Chapa (Telebirr, CBE Birr, cards) or eligible COD, and track orders live.
              </p>
            </div>

            <div className="p-6 rounded-2xl bg-white dark:bg-[#11221C] border border-[#E2EAE5] dark:border-[#1E3A2F] space-y-3">
              <div className="w-10 h-10 rounded-xl bg-[#E8F5E9] dark:bg-[#18352A] flex items-center justify-center text-[#075C3B] dark:text-[#10B981]">
                <Truck className="w-5 h-5" />
              </div>
              <h3 className="text-base font-bold text-[#11382B] dark:text-white">Delivery &amp; Freight Workers</h3>
              <p className="text-xs sm:text-sm text-[#527063] dark:text-[#88A89A] leading-relaxed">
                Couriers and truck operators operate across local last-mile zones and inter-city corridors based on registered payload capacity and refrigeration capability, sharing live route progress cleanly.
              </p>
            </div>
          </div>
        </section>

        {/* Trust, Verification & Inter-City Safety */}
        <section id="trust" className="py-8 sm:py-12 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto scroll-mt-24">
          <div className="rounded-3xl bg-[#0A3828] dark:bg-[#081E16] text-white p-6 sm:p-10 border border-[#144F3A] dark:border-[#1E3A2F]">
            <h2 className="text-xl sm:text-3xl font-extrabold text-white">
              Trust, Safety &amp; Logistics Escrow Safeguards
            </h2>
            <p className="mt-2 text-xs sm:text-sm text-[#A8D3C0] max-w-2xl">
              Every transaction is governed by server-enforced rules designed to protect farmers, buyers, and delivery partners.
            </p>

            <div className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="p-4 rounded-2xl bg-white/10 border border-white/15 space-y-2">
                <ShieldCheck className="w-5 h-5 text-[#34D399]" />
                <h3 className="text-sm font-bold">Chapa Server Verification</h3>
                <p className="text-xs text-[#C8E6C9] leading-relaxed">
                  Online payments are confirmed strictly via Chapa backend verification and webhooks with safe retry on failed attempts.
                </p>
              </div>
              <div className="p-4 rounded-2xl bg-white/10 border border-white/15 space-y-2">
                <Scale className="w-5 h-5 text-[#34D399]" />
                <h3 className="text-sm font-bold">6-Digit OTP &amp; Scale Checks</h3>
                <p className="text-xs text-[#C8E6C9] leading-relaxed">
                  Recipients verify physical delivery quantities before providing their handover OTP or confirming gate scale weights on bulk freight.
                </p>
              </div>
              <div className="p-4 rounded-2xl bg-white/10 border border-white/15 space-y-2">
                <CheckCircle2 className="w-5 h-5 text-[#34D399]" />
                <h3 className="text-sm font-bold">Confidential Reporting &amp; Reviews</h3>
                <p className="text-xs text-[#C8E6C9] leading-relaxed">
                  Ratings require a completed order, while safety reports go privately to moderators with reporter identity kept strictly confidential.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Community Voices / Verified Testimonials */}
        <Testimonials
          testimonials={overview?.testimonials ?? []}
          summary={overview?.testimonialSummary ?? null}
          loading={loading}
        />

        {/* Join Us */}
        <section id="join-us" className="py-8 sm:py-14 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto scroll-mt-24">
          <div className="rounded-3xl bg-white dark:bg-[#11221C] border border-[#D5E3DB] dark:border-[#1E3A2F] p-6 sm:p-10 lg:p-12 text-center shadow-sm">
            <h2 className="text-xl sm:text-3xl font-extrabold text-[#11382B] dark:text-[#F3FAF6]">
              Join Us
            </h2>
            <p className="mt-3 text-sm sm:text-base text-[#4A675B] dark:text-[#A7BFB2] max-w-2xl mx-auto leading-relaxed">
              Whether you are a farmer looking to reach more customers, a buyer searching for quality agricultural products, or a delivery partner helping connect markets, AgriMarket welcomes you.
            </p>
            <p className="mt-2 text-sm sm:text-base font-semibold text-[#11382B] dark:text-[#E8F7EE] max-w-2xl mx-auto leading-relaxed">
              Together, we are building stronger connections between farmers and the communities they serve.
            </p>
            <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
              <Link
                href="/signup"
                prefetch={false}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-[#075C3B] hover:bg-[#05462D] dark:bg-[#10B981] dark:hover:bg-[#059669] text-white text-xs sm:text-sm font-bold shadow-sm transition-colors"
              >
                <span>Get Started</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                href="/products"
                prefetch={false}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-full border border-[#075C3B]/30 dark:border-[#10B981]/50 text-[#075C3B] dark:text-[#34D399] hover:bg-emerald-50 dark:hover:bg-[#18352A] text-xs sm:text-sm font-bold transition-colors"
              >
                <span>Explore Marketplace</span>
              </Link>
            </div>
          </div>
        </section>
      </main>

      <Footer />

      <CartDrawer
        isOpen={isCartDrawerOpen}
        onClose={() => setIsCartDrawerOpen(false)}
        items={cart}
        currentLocation={currentLocation}
        onUpdateQuantity={updateQuantity}
        onRemoveItem={removeItem}
        onClearCart={clearCart}
      />
    </div>
  );
}
