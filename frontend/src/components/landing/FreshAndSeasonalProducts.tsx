"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import {
  Sparkles,
  MapPin,
  Star,
  Heart,
  Check,
  ArrowRight,
  Zap,
  ShoppingBag,
  RefreshCw,
} from "lucide-react";
import { Product } from "@/types";
import { useAuth } from "@/context/AuthContext";
import { useCart } from "@/context/CartContext";
import { AuthRequiredModal } from "@/components/auth/AuthRequiredModal";
import { buyerApi } from "@/lib/buyerApi";
import { useT } from "@/context/LanguageContext";

interface FeaturedProductItem {
  id: string;
  name: string;
  farmerId: string;
  farmerName: string;
  farmName: string;
  categoryTag: string;
  distanceKm: number;
  pricePerKg: number;
  rating: number;
  reviewsCount: number;
  image: string;
  description: string;
  unit: string;
  stockQuantity: number;
  originCity?: string;
  intercityEligible?: boolean;
  isOrganic?: boolean;
}

interface FreshAndSeasonalProductsProps {
  onAddToCart?: (product: Product) => void;
  searchQuery?: string;
  selectedCategory?: string;
  onClearFilters?: () => void;
}

export const FreshAndSeasonalProducts: React.FC<
  FreshAndSeasonalProductsProps
> = ({
  onAddToCart,
  searchQuery = "",
  selectedCategory = "all",
  onClearFilters,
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
      });
      if (res?.data && Array.isArray(res.data)) {
        const mapped: FeaturedProductItem[] = res.data.map((p: any) => ({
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
          distanceKm:
            typeof p.distanceKm === "number"
              ? Number(p.distanceKm.toFixed(1))
              : 0,
          pricePerKg: Number(p.pricePerUnit || p.price || 0),
          rating: typeof p.rating === "number" ? p.rating : 0,
          reviewsCount: p.reviewsCount ?? 0,
          image:
            p.imageUrl ||
            p.images?.[0]?.url ||
            p.images?.[0]?.imageUrl ||
            "/images/prod_tomatoes.jpg",
          description: p.description || "",
          unit: p.unit || "kg",
          stockQuantity: p.availableStock ?? p.stockQuantity ?? 0,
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
  }, [searchQuery, selectedCategory]);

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
    category: "vegetables",
    farmerId: item.farmerId,
    farmerName: item.farmerName,
    farmName: item.farmName,
    farmerLocation: `${item.distanceKm} km away`,
    price: item.pricePerKg,
    unit: item.unit || "kg",
    availableQty: item.stockQuantity,
    minimumOrder: 1,
    harvestDate: "Fresh Harvest",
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
      <div
        id="farmers"
        className="absolute -top-24 left-0 pointer-events-none"
      />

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

      {/* 5 Product Cards Grid (5th card spans 2 columns on mobile for a balanced 2-column layout) */}
      {loading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 sm:gap-4 lg:gap-5">
          {Array.from({ length: 5 }).map((_, idx) => (
            <div
              key={idx}
              className="h-64 rounded-2xl bg-slate-100 dark:bg-[#11221C] animate-pulse border border-[#E2EAE5] dark:border-[#1E3A2F]"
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
                className="px-4 py-1.5 rounded-xl bg-[#173F35] text-white font-semibold hover:bg-[#103028] cursor-pointer"
              >
                {t("landing.products.clearFilters")}
              </button>
            )}
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 sm:gap-4 lg:gap-5">
          {productsList.slice(0, 5).map((prod, idx) => {
            const isFav = !!favorites[prod.id];
            const isLastSingleOnMobile = idx === 4;

            return (
              <div
                key={prod.id}
                onClick={() => handleCardClick(prod)}
                className={`group bg-white dark:bg-[#11221C] rounded-xl sm:rounded-2xl overflow-hidden border border-[#E2EAE5] dark:border-[#1E3A2F] hover:border-[#2E7D32]/50 dark:hover:border-[#34D399]/50 hover:shadow-md transition-all duration-200 cursor-pointer ${
                  isLastSingleOnMobile
                    ? "col-span-2 sm:col-span-1 flex flex-row sm:flex-col"
                    : "flex flex-col"
                }`}
              >
                {/* Product Image & Favorite Button */}
                <div
                  className={`relative overflow-hidden bg-slate-100 dark:bg-slate-900 shrink-0 ${
                    isLastSingleOnMobile
                      ? "w-28 xs:w-36 sm:w-full h-auto sm:h-40 min-h-[120px]"
                      : "w-full h-28 xs:h-32 sm:h-40"
                  }`}
                >
                  <img
                    src={prod.image}
                    alt={prod.name}
                    className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                    loading="lazy"
                  />
                  <button
                    type="button"
                    onClick={(e) => toggleFavorite(prod.id, e)}
                    aria-label={t("landing.products.favoriteAria", {
                      name: prod.name,
                    })}
                    className="absolute top-2 right-2 w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-black/40 hover:bg-black/60 backdrop-blur-md flex items-center justify-center transition-colors text-white cursor-pointer"
                  >
                    <Heart
                      className={`w-3.5 h-3.5 sm:w-4 sm:h-4 transition-colors ${
                        isFav ? "fill-red-500 text-red-500" : "text-white"
                      }`}
                    />
                  </button>
                </div>

                {/* Product Info */}
                <div className="p-2.5 sm:p-4 flex flex-col flex-1 justify-between min-w-0">
                  <div>
                    <h3 className="font-bold text-xs sm:text-base text-[#11382B] dark:text-[#EDF7F1] group-hover:text-[#2E7D32] dark:group-hover:text-[#34D399] transition-colors truncate">
                      {prod.name}
                    </h3>
                    <p className="text-[10px] sm:text-[11px] text-[#638275] dark:text-[#7A9C8D] font-medium mt-0.5 truncate">
                      {prod.categoryTag}
                    </p>

                    {/* Price */}
                    <div className="mt-1.5 sm:mt-2.5 flex items-baseline gap-1">
                      <span className="text-xs sm:text-base font-extrabold text-[#11382B] dark:text-[#F3FAF6]">
                        ETB {prod.pricePerKg}
                      </span>
                      <span className="text-[10px] sm:text-[11px] text-[#638275] dark:text-[#7A9C8D]">
                        / {prod.unit || "kg"}
                      </span>
                    </div>

                    {/* Distance & Rating */}
                    <div className="mt-1.5 sm:mt-2.5 flex items-center justify-between text-[10px] sm:text-[11px] text-[#638275] dark:text-[#7A9C8D] pt-1.5 sm:pt-2 border-t border-[#F0F5F2] dark:border-[#1E3A2F]">
                      <div className="flex items-center gap-1 truncate pr-1">
                        <MapPin className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#2E7D32] dark:text-[#34D399] shrink-0" />
                        <span className="truncate">{prod.distanceKm} km</span>
                      </div>
                      <div className="flex items-center gap-1 text-[#2E7D32] dark:text-[#34D399] font-semibold shrink-0">
                        <Star
                          className={`w-3 h-3 sm:w-3.5 sm:h-3.5 ${prod.reviewsCount > 0 ? "fill-amber-400 text-amber-400" : "text-zinc-300 dark:text-zinc-600"}`}
                        />
                        {prod.reviewsCount > 0 ? (
                          <>
                            <span>{prod.rating}</span>
                            <span className="text-[#89A398] dark:text-[#5F8372] font-normal">
                              ({prod.reviewsCount})
                            </span>
                          </>
                        ) : (
                          <span className="text-[#89A398] dark:text-[#5F8372] font-normal">
                            {t("landing.products.noRatings")}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Action Buttons: Add to Cart & Buy Now */}
                  <div className="mt-2.5 sm:mt-4 grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={(e) => handleAdd(prod, e)}
                      className="py-2 px-1.5 rounded-lg sm:rounded-xl border border-[#2E7D32] dark:border-[#34D399] text-[#2E7D32] dark:text-[#34D399] hover:bg-[#E8F5E9] dark:hover:bg-[#163327] text-[10px] sm:text-xs font-semibold tracking-wide transition-all flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <ShoppingBag className="w-3 h-3" />
                      <span>{t("landing.products.cart")}</span>
                    </button>

                    <button
                      type="button"
                      onClick={(e) => handleBuyNow(prod, e)}
                      className="py-2 px-1.5 rounded-lg sm:rounded-xl bg-[#2E7D32] hover:bg-[#1B5E20] dark:bg-[#10B981] dark:hover:bg-[#059669] text-white text-[10px] sm:text-xs font-semibold tracking-wide transition-all flex items-center justify-center gap-1 shadow-xs hover:shadow cursor-pointer"
                    >
                      <Zap className="w-3 h-3 fill-current" />
                      <span>{t("landing.products.buy")}</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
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
