"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { Sparkles, Check, ArrowRight, RefreshCw } from "lucide-react";
import { Product } from "@/types";
import { useAuth } from "@/context/AuthContext";
import { useCart } from "@/context/CartContext";
import { AuthRequiredModal } from "@/components/auth/AuthRequiredModal";
import { ProductShowcaseCard } from "@/components/marketplace/ProductShowcaseCard";
import { formatDistanceRangeKm } from "@/lib/distance";
import { buyerApi } from "@/lib/buyerApi";
import { useT } from "@/context/LanguageContext";

interface FeaturedProductItem {
  id: string;
  name: string;
  farmerId: string;
  farmerName: string;
  farmName: string;
  categoryTag: string;
  categorySlug?: string | null;
  distanceKm: number;
  distanceRangeDisplay?: string | null;
  pricePerKg: number;
  rating: number;
  reviewsCount: number;
  image: string;
  description: string;
  unit: string;
  stockQuantity: number;
  minOrderQty?: number | null;
  qualityGrade?: string | null;
  farmerVerified?: boolean;
  harvestDate?: string | null;
  originCity?: string;
  intercityEligible?: boolean;
  isOrganic?: boolean;
}

interface FreshAndSeasonalProductsProps {
  onAddToCart?: (product: Product) => void;
  searchQuery?: string;
  selectedCategory?: string;
  onClearFilters?: () => void;
  userCoords?: { latitude: number; longitude: number } | null;
}

export const FreshAndSeasonalProducts: React.FC<
  FreshAndSeasonalProductsProps
> = ({
  onAddToCart,
  searchQuery = "",
  selectedCategory = "all",
  onClearFilters,
  userCoords,
}) => {
  const router = useRouter();
  const t = useT();
  const { user, isAuthenticated } = useAuth();
  const { addToCart, setIsCartDrawerOpen } = useCart();

  const [productsList, setProductsList] = useState<FeaturedProductItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [favorites, setFavorites] = useState<Record<string, boolean>>({});
  const [addedNotice, setAddedNotice] = useState<string | null>(null);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authRedirectUrl, setAuthRedirectUrl] = useState<string>("/products");

  const loadLiveFeatured = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const normalizedSearch = searchQuery.trim();
      const normalizedCategory =
        selectedCategory && selectedCategory !== "all"
          ? selectedCategory
          : undefined;
      const res = await buyerApi.searchProducts({
        limit: 8,
        search: normalizedSearch || undefined,
        category: normalizedCategory,
        lat: userCoords?.latitude,
        lng: userCoords?.longitude,
        sortBy: userCoords ? "distance" : undefined,
      });
      // Handle both { data: [...] } and { data: { data: [...] } } shapes
      const rawProducts = Array.isArray(res?.data)
        ? res.data
        : Array.isArray(res?.data?.data)
        ? res.data.data
        : Array.isArray(res?.data?.items)
        ? res.data.items
        : [];
      if (rawProducts.length > 0) {
        const mapped: FeaturedProductItem[] = rawProducts.map((p: any) => ({
          id: p.id,
          name: p.name || p.title || "Farm Harvest",
          farmerId: p.farmerId || "",
          farmerName:
            p.farmerName ||
            p.farmer?.fullName ||
            p.farmerProfile?.farmName ||
            "Verified Regional Producer",
          farmName:
            p.farmName ||
            p.farmerProfile?.farmName ||
            p.farmerName ||
            "Family Farm",
          categoryTag: p.categoryName || "Fresh Produce",
          categorySlug: p.categorySlug ?? null,
          distanceKm:
            typeof p.distanceKm === "number"
              ? Number(p.distanceKm.toFixed(1))
              : 0,
          distanceRangeDisplay: p.distanceRangeDisplay ?? null,
          pricePerKg: Number(p.pricePerUnit || p.price || 0),
          rating: typeof p.rating === "number" ? p.rating : 0,
          reviewsCount: p.reviewsCount ?? 0,
          image:
            p.imageUrl ||
            p.images?.[0]?.url ||
            p.images?.[0]?.imageUrl ||
            "/images/cat_vegetables.jpg",
          description: p.description || "",
          unit: p.unit || "kg",
          stockQuantity: p.availableStock ?? p.stockQuantity ?? 0,
          minOrderQty:
            typeof p.minOrderQty === "number"
              ? p.minOrderQty
              : Number(p.minOrderQty || 1),
          qualityGrade: p.qualityGrade ?? null,
          farmerVerified:
            typeof p.farmerVerified === "boolean" ? p.farmerVerified : true,
          harvestDate: p.harvestDate ?? null,
          originCity: p.originCity,
          intercityEligible: Boolean(p.intercityEligible),
          isOrganic: Boolean(p.isOrganic),
        }));
        setProductsList(mapped);
      } else {
        setProductsList([]);
      }
    } catch (err: any) {
      setProductsList([]);
      setLoadError(err?.message || t("landing.products.loadError"));
    } finally {
      setLoading(false);
    }
  }, [searchQuery, selectedCategory, userCoords]);

  useEffect(() => {
    const timer = setTimeout(
      () => {
        loadLiveFeatured();
      },
      searchQuery.trim() ? 250 : 0,
    );
    return () => clearTimeout(timer);
  }, [loadLiveFeatured, searchQuery]);

  useEffect(() => {
    if (
      !isAuthenticated ||
      !user ||
      (user.role !== "BUYER" &&
        user.role !== "ADMIN" &&
        user.role !== "SUPERADMIN")
    ) {
      setFavorites({});
      return;
    }
    buyerApi
      .getFavorites()
      .then((res) => {
        const list = Array.isArray(res?.data) ? res.data : [];
        const map: Record<string, boolean> = {};
        list.forEach((fav: any) => {
          const fid = fav.listingId || fav.id || fav.listing?.id;
          if (fid) map[fid] = true;
        });
        setFavorites(map);
      })
      .catch(() => {});
  }, [isAuthenticated, user]);

  const toggleFavorite = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!isAuthenticated || !user) {
      setAuthRedirectUrl("/dashboard/buyer?tab=favorites");
      setShowAuthModal(true);
      return;
    }
    if (
      user.role !== "BUYER" &&
      user.role !== "ADMIN" &&
      user.role !== "SUPERADMIN"
    ) {
      return;
    }
    const prevVal = Boolean(favorites[id]);
    setFavorites((prev) => ({ ...prev, [id]: !prevVal }));
    try {
      const res = await buyerApi.toggleFavorite(id);
      if (typeof res?.data?.isFavorited === "boolean") {
        setFavorites((prev) => ({ ...prev, [id]: res.data.isFavorited }));
      }
    } catch {
      setFavorites((prev) => ({ ...prev, [id]: prevVal }));
    }
  };

  const createProduct = (item: FeaturedProductItem): Product => ({
    id: item.id,
    name: item.name,
    category: item.categorySlug || item.categoryTag || "produce",
    farmerId: item.farmerId,
    farmerName: item.farmerName,
    farmName: item.farmName,
    farmerLocation: `${formatDistanceRangeKm(item.distanceKm, item.distanceRangeDisplay)} away`,
    price: item.pricePerKg,
    unit: item.unit || "kg",
    availableQty: item.stockQuantity,
    minimumOrder: item.minOrderQty || 1,
    harvestDate: item.harvestDate
      ? new Date(item.harvestDate).toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
          year: "numeric",
        })
      : "Available Now",
    cultivationMethod: item.isOrganic
      ? "Certified Organic"
      : "Heirloom / Natural",
    originCity: item.originCity || "Ethiopia",
    isIntercityEligible: Boolean(item.intercityEligible),
    image: item.image,
    description: item.description,
    storageNotes: "Keep in ventilated produce crate or refrigeration.",
  });

  const handleAdd = (item: FeaturedProductItem, e: React.MouseEvent) => {
    e.stopPropagation();
    const product = createProduct(item);
    if (onAddToCart) {
      onAddToCart(product);
    } else {
      addToCart(product, 1);
    }
    setAddedNotice(item.name);
    setTimeout(() => setAddedNotice(null), 2500);
  };

  const handleBuyNow = (item: FeaturedProductItem, e: React.MouseEvent) => {
    e.stopPropagation();
    const product = createProduct(item);

    // If guest, show auth prompt
    if (!isAuthenticated || !user) {
      setAuthRedirectUrl(`/dashboard/buyer?buyNow=${item.id}`);
      setShowAuthModal(true);
      return;
    }

    // Role check
    if (
      user.role !== "BUYER" &&
      user.role !== "ADMIN" &&
      user.role !== "SUPERADMIN"
    ) {
      router.push(`/products/${item.id}`);
      return;
    }

    addToCart(product, 1);
    setIsCartDrawerOpen(true);
  };

  const handleCardClick = (item: FeaturedProductItem) => {
    // Navigate to product detail page without forcing auth
    router.push(`/products/${item.id}`);
  };

  return (
    <section
      id="products"
      className="py-14 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto border-t border-[#EDF3EF] dark:border-[#1A3329] scroll-mt-20 relative"
    >
      {/* Toast Notification with Check icon */}
      {addedNotice && (
        <div className="fixed bottom-6 right-6 z-50 bg-[#143D2D] dark:bg-[#10B981] text-white px-4 py-3 rounded-2xl shadow-xl text-xs sm:text-sm font-semibold flex items-center gap-2.5 animate-bounce">
          <div className="w-5 h-5 rounded-full bg-white/20 flex items-center justify-center shrink-0">
            <Check className="w-3.5 h-3.5 text-white stroke-[3]" />
          </div>
          <span>
            {t("landing.products.toastAdded", { name: addedNotice ?? "" })}
          </span>
        </div>
      )}

      {/* Header with View All Products Link */}
      <div className="flex flex-row items-end justify-between mb-6 sm:mb-8 gap-2">
        <div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#E8F5E9] dark:bg-[#163327] text-[#2E7D32] dark:text-[#34D399] text-xs font-semibold tracking-wide mb-2 sm:mb-3 border border-emerald-200/50 dark:border-emerald-800/40">
            <Sparkles className="w-3.5 h-3.5 text-[#2E7D32] dark:text-[#34D399]" />
            <span>{t("landing.products.badge")}</span>
          </div>

          <h2 className="text-xl xs:text-2xl sm:text-3xl lg:text-4xl font-extrabold text-[#11382B] dark:text-[#E8F7EE] tracking-tight">
            {t("landing.products.title")}
          </h2>
          <p className="mt-1 sm:mt-2 text-xs sm:text-base text-[#4A675B] dark:text-[#88A89A] line-clamp-1 sm:line-clamp-none">
            {t("landing.products.subtitle")}
          </p>
        </div>

        <button
          onClick={() => router.push("/products")}
          className="inline-flex items-center gap-1 text-xs sm:text-sm font-semibold text-[#2E7D32] dark:text-[#34D399] hover:text-[#1B5E20] dark:hover:text-[#6EE7B7] transition-colors shrink-0 mb-1 cursor-pointer"
        >
          <span className="hidden xs:inline">
            {t("landing.products.viewAll")}
          </span>
          <span className="xs:hidden">
            {t("landing.products.viewAllShort")}
          </span>
          <ArrowRight className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
        </button>
      </div>

      {/* Product Cards Grid */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div
              key={idx}
              className="h-80 rounded-2xl bg-slate-100 dark:bg-[#0B2016] animate-pulse border border-[#E2EAE5] dark:border-[#183829]"
            />
          ))}
        </div>
      ) : loadError ? (
        <div className="p-8 rounded-2xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-center space-y-2">
          <p className="text-xs font-semibold text-rose-700 dark:text-rose-300">
            {loadError}
          </p>
          <button
            onClick={loadLiveFeatured}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-bold hover:bg-rose-700 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>{t("landing.products.retry")}</span>
          </button>
        </div>
      ) : productsList.length === 0 ? (
        <div className="p-8 rounded-2xl bg-white dark:bg-[#11221C] border border-[#E2EAE5] dark:border-[#1E3A2F] text-center space-y-3 text-xs text-[#638275] dark:text-[#7A9C8D]">
          <p>
            {searchQuery.trim() || selectedCategory !== "all"
              ? t("landing.products.emptyFiltered")
              : t("landing.products.empty")}
          </p>
          {(searchQuery.trim() || selectedCategory !== "all") &&
            onClearFilters && (
              <button
                type="button"
                onClick={onClearFilters}
                className="px-4 py-1.5 rounded-xl bg-[#075C3B] dark:bg-[#10B981] text-white dark:text-[#042117] font-semibold cursor-pointer"
              >
                {t("landing.products.clearFilters")}
              </button>
            )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 items-start">
          {productsList.slice(0, 4).map((prod) => (
            <ProductShowcaseCard
              key={prod.id}
              product={{
                id: prod.id,
                name: prod.name,
                farmerId: prod.farmerId,
                farmerName: prod.farmerName,
                farmName: prod.farmName,
                categoryName: prod.categoryTag,
                categorySlug: prod.categorySlug,
                description: prod.description,
                pricePerUnit: prod.pricePerKg,
                unit: prod.unit,
                stockQuantity: prod.stockQuantity,
                qualityGrade: prod.qualityGrade,
                harvestDate: prod.harvestDate,
                minOrderQty: prod.minOrderQty,
                farmerVerified: prod.farmerVerified,
                distanceKm: prod.distanceKm,
                distanceRangeDisplay: prod.distanceRangeDisplay,
                rating: prod.rating,
                reviewsCount: prod.reviewsCount,
                imageUrl: prod.image,
                intercityEligible: prod.intercityEligible,
                originCity: prod.originCity,
              }}
              isFavorite={!!favorites[prod.id]}
              onCardClick={() => handleCardClick(prod)}
              onAddToCart={(_, e) => handleAdd(prod, e)}
              onBuyNow={(_, e) => handleBuyNow(prod, e)}
              onToggleFavorite={toggleFavorite}
            />
          ))}
        </div>
      )}

      <AuthRequiredModal
        isOpen={showAuthModal}
        onClose={() => setShowAuthModal(false)}
        redirectUrl={authRedirectUrl}
      />
    </section>
  );
};
