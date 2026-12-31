import React, { useCallback, useMemo, useState } from 'react';
import {
  Alert,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  Pressable,
  FlatList,
  ListRenderItemInfo,
} from 'react-native';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../contexts/LanguageContext';
import { useTheme } from '../../contexts/ThemeContext';
import { useToast } from '../../contexts/ToastContext';
import { buyerApi } from '../../services/buyerApi';
import { useAsyncResource } from '../../hooks/useAsyncResource';
import { useAutoLocationDiscovery } from '../../hooks/useAutoLocationDiscovery';
import { optimizeCloudinaryUrl } from '../../utils/cloudinaryUrl';
import { extractList, getErrorMessage } from '../../utils/format';
import { ErrorView } from '../../components/ui';
import { DashboardSkeleton } from '../../components/dashboard';
import { LanguageSelector } from '../../components/LanguageSelector';
import { HeaderNotificationBell } from '../../components/HeaderNotificationBell';
import { HeaderProfileAvatar } from '../../components/HeaderProfileAvatar';
import { Colors, FontSize, Radius, Spacing, useThemeColors } from '../../constants/theme';
import { CategoryItem, FarmerSummary, ProductListing } from '../../types';

// ─── Category color tints ─────────────────────────────────────────────────────

const CATEGORY_TINTS: string[] = [
  '#D1FAE5', // green
  '#FEF3C7', // gold
  '#FECACA', // terracotta/red
  '#DBEAFE', // blue
  '#EDE9FE', // purple
  '#D1FAE5',
  '#FEF3C7',
  '#FECACA',
];

const CATEGORY_ICON_COLORS: string[] = [
  '#065F46',
  '#92400E',
  '#991B1B',
  '#1E40AF',
  '#5B21B6',
  '#065F46',
  '#92400E',
  '#991B1B',
];

function categoryTint(index: number): string {
  return CATEGORY_TINTS[index % CATEGORY_TINTS.length];
}

function categoryIconColor(index: number): string {
  return CATEGORY_ICON_COLORS[index % CATEGORY_ICON_COLORS.length];
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function getTimeGreeting(): string {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

function categoryName(raw: CategoryItem | string): string {
  if (typeof raw === 'string') return raw;
  return raw.name ?? '';
}

function productCategoryStr(p: ProductListing): string {
  if (!p.category) return '';
  if (typeof p.category === 'string') return p.category;
  return p.category.name ?? '';
}

// ─── Interfaces ───────────────────────────────────────────────────────────────

interface HomeData {
  categories: Array<CategoryItem | string>;
  categoriesFallback: boolean;
  products: ProductListing[];
  farmers: FarmerSummary[];
}

// ─── Sidebar Drawer ───────────────────────────────────────────────────────────

interface SidebarProps {
  visible: boolean;
  onClose: () => void;
}

function SidebarDrawer({ visible, onClose }: SidebarProps) {
  const theme = useThemeColors();
  const { mode, setThemeMode } = useTheme();
  const { language, setLanguage, orderedLanguages } = useLanguage();
  const { user, isAuthenticated } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [langOpen, setLangOpen] = useState(false);

  const themeIcon: keyof typeof Ionicons.glyphMap =
    mode === 'dark' ? 'moon' : mode === 'light' ? 'sunny' : 'contrast-outline';
  const themeLabel = mode === 'dark' ? 'Dark' : mode === 'light' ? 'Light' : 'System';

  function cycleTheme() {
    if (mode === 'light') void setThemeMode('dark');
    else if (mode === 'dark') void setThemeMode('system');
    else void setThemeMode('light');
  }

  function navigate(path: string, params?: Record<string, string>) {
    onClose();
    if (params) {
      router.push({ pathname: path as Parameters<typeof router.push>[0], params } as Parameters<typeof router.push>[0]);
    } else {
      router.push(path as Parameters<typeof router.push>[0]);
    }
  }

  const currentLang = orderedLanguages.find((l) => l.code === language);
  const currentLangLabel = currentLang?.nativeLabel ?? currentLang?.label ?? language.toUpperCase();

  const navItems: {
    label: string;
    icon: keyof typeof Ionicons.glyphMap;
    path: string;
    params?: Record<string, string>;
  }[] = [
    { label: 'Home', icon: 'home-outline', path: '/(buyer)/home' },
    { label: 'Farmers', icon: 'people-outline', path: '/shared/farmers' },
    { label: 'Marketplace', icon: 'storefront-outline', path: '/(buyer)/browse' },
    { label: 'Categories', icon: 'grid-outline', path: '/(buyer)/browse', params: { scrollTo: 'categories' } },
    { label: 'How It Works', icon: 'information-circle-outline', path: '/shared/legal', params: { tab: 'how-it-works' } },
    { label: 'Intercity Trade', icon: 'bus-outline', path: '/(buyer)/browse', params: { intercity: '1' } },
    { label: 'About', icon: 'leaf-outline', path: '/shared/legal', params: { tab: 'about' } },
  ];

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <Pressable style={styles.drawerOverlay} onPress={onClose}>
        <Pressable
          style={[
            styles.drawerSheet,
            {
              backgroundColor: theme.surface,
              paddingTop: insets.top + Spacing.md,
              paddingBottom: insets.bottom + Spacing.lg,
            },
          ]}
          onPress={(e) => e.stopPropagation()}
        >
          {/* Logo row */}
          <View style={styles.drawerLogoRow}>
            <View style={styles.drawerLogoLeft}>
              <View style={[styles.drawerLogoIcon, { backgroundColor: theme.primary }]}>
                <Ionicons name="leaf" size={18} color={theme.primaryOnDarkText} />
              </View>
              <Text style={[styles.drawerLogoText, { color: theme.text }]}>AgriMarket</Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Ionicons name="close" size={24} color={theme.textMuted} />
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} style={{ flex: 1 }}>
            {/* Language picker */}
            <View style={[styles.drawerSection, { borderColor: theme.border }]}>
              <TouchableOpacity
                style={styles.drawerControl}
                onPress={() => setLangOpen((v) => !v)}
                activeOpacity={0.7}
              >
                <View style={styles.drawerControlLeft}>
                  <Ionicons name="globe-outline" size={20} color={theme.primary} />
                  <Text style={[styles.drawerControlLabel, { color: theme.text }]}>
                    Language
                  </Text>
                </View>
                <View style={styles.drawerControlRight}>
                  <Text style={[styles.drawerControlValue, { color: theme.textSecondary }]}>
                    {currentLangLabel}
                  </Text>
                  <Ionicons
                    name={langOpen ? 'chevron-up' : 'chevron-down'}
                    size={16}
                    color={theme.textMuted}
                  />
                </View>
              </TouchableOpacity>

              {langOpen && (
                <View
                  style={[
                    styles.langDropdown,
                    { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
                  ]}
                >
                  {orderedLanguages.map((lang) => (
                    <TouchableOpacity
                      key={lang.code}
                      style={[
                        styles.langOption,
                        language === lang.code && {
                          backgroundColor: theme.primaryTint,
                        },
                      ]}
                      onPress={() => {
                        void setLanguage(lang.code);
                        setLangOpen(false);
                      }}
                    >
                      <Text
                        style={[
                          styles.langOptionLabel,
                          {
                            color:
                              language === lang.code ? theme.primary : theme.text,
                            fontWeight: language === lang.code ? '700' : '400',
                          },
                        ]}
                      >
                        {lang.nativeLabel}
                      </Text>
                      <Text style={[styles.langOptionSub, { color: theme.textMuted }]}>
                        {lang.label}
                      </Text>
                      {language === lang.code && (
                        <Ionicons name="checkmark" size={16} color={theme.primary} />
                      )}
                    </TouchableOpacity>
                  ))}
                </View>
              )}
            </View>

            {/* Theme toggle */}
            <View style={[styles.drawerSection, { borderColor: theme.border }]}>
              <TouchableOpacity
                style={styles.drawerControl}
                onPress={cycleTheme}
                activeOpacity={0.7}
              >
                <View style={styles.drawerControlLeft}>
                  <Ionicons name={themeIcon} size={20} color={theme.primary} />
                  <Text style={[styles.drawerControlLabel, { color: theme.text }]}>Theme</Text>
                </View>
                <View style={styles.drawerControlRight}>
                  <Text style={[styles.drawerControlValue, { color: theme.textSecondary }]}>
                    {themeLabel}
                  </Text>
                  <Ionicons name="swap-horizontal-outline" size={16} color={theme.textMuted} />
                </View>
              </TouchableOpacity>
            </View>

            {/* Navigation items */}
            <View style={[styles.drawerNavSection, { borderColor: theme.border }]}>
              {navItems.map((item) => (
                <TouchableOpacity
                  key={item.label}
                  style={styles.drawerNavItem}
                  onPress={() => navigate(item.path, item.params)}
                  activeOpacity={0.7}
                >
                  <Ionicons name={item.icon} size={20} color={theme.primary} />
                  <Text style={[styles.drawerNavLabel, { color: theme.text }]}>
                    {item.label}
                  </Text>
                  <Ionicons
                    name="chevron-forward"
                    size={16}
                    color={theme.textMuted}
                    style={{ marginLeft: 'auto' }}
                  />
                </TouchableOpacity>
              ))}
            </View>

            {/* Divider */}
            <View style={[styles.drawerDivider, { backgroundColor: theme.border }]} />

            {/* Auth section */}
            {isAuthenticated && user ? (
              <View style={styles.drawerAuthSection}>
                <View style={styles.drawerUserRow}>
                  <View
                    style={[styles.drawerAvatar, { backgroundColor: theme.primaryTint }]}
                  >
                    <Text style={[styles.drawerAvatarText, { color: theme.primary }]}>
                      {(user.fullName || 'U').charAt(0).toUpperCase()}
                    </Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text
                      style={[styles.drawerUserName, { color: theme.text }]}
                      numberOfLines={1}
                    >
                      {user.fullName}
                    </Text>
                    <Text
                      style={[styles.drawerUserRole, { color: theme.textMuted }]}
                      numberOfLines={1}
                    >
                      {user.role === 'FARMER'
                        ? 'Farmer Account'
                        : user.role === 'DELIVERY_WORKER'
                          ? 'Courier Account'
                          : 'Buyer Account'}
                    </Text>
                  </View>
                </View>
                <TouchableOpacity
                  style={[styles.drawerPrimaryBtn, { backgroundColor: theme.primary }]}
                  onPress={() => navigate('/shared/account-settings')}
                >
                  <Text style={[styles.drawerPrimaryBtnText, { color: theme.primaryOnDarkText }]}>
                    My Account
                  </Text>
                </TouchableOpacity>
              </View>
            ) : (
              <View style={styles.drawerAuthSection}>
                <TouchableOpacity
                  style={[styles.drawerPrimaryBtn, { backgroundColor: theme.primary }]}
                  onPress={() => navigate('/(auth)/login')}
                >
                  <Text style={[styles.drawerPrimaryBtnText, { color: theme.primaryOnDarkText }]}>
                    Sign In
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[
                    styles.drawerOutlineBtn,
                    { borderColor: theme.primary },
                  ]}
                  onPress={() => navigate('/(auth)/register')}
                >
                  <Text style={[styles.drawerOutlineBtnText, { color: theme.primary }]}>
                    Create Account
                  </Text>
                </TouchableOpacity>
              </View>
            )}
          </ScrollView>
        </Pressable>
        {/* Right tap area to close */}
        <Pressable style={styles.drawerDismissArea} onPress={onClose} />
      </Pressable>
    </Modal>
  );
}

// ─── Product Card ─────────────────────────────────────────────────────────────

interface ProductCardProps {
  product: ProductListing;
  tintIndex: number;
  isFavorite: boolean;
  onPress: () => void;
  onFavorite: () => void;
}

function ProductCard({ product, tintIndex, isFavorite, onPress, onFavorite }: ProductCardProps) {
  const theme = useThemeColors();
  const tint = categoryTint(tintIndex);
  const iconColor = categoryIconColor(tintIndex);
  const price = product.pricePerUnit || product.price || 0;
  const unit = product.unit || 'kg';

  const imgs = product.images;
  let rawImgUrl: string | null = null;
  if (Array.isArray(imgs) && imgs.length > 0) {
    const first = imgs[0];
    rawImgUrl = typeof first === 'string' ? first : first?.url || null;
  } else {
    rawImgUrl = product.imageUrl || null;
  }
  const optimizedImgUrl = optimizeCloudinaryUrl(rawImgUrl, { width: 420, height: 320 });

  return (
    <TouchableOpacity
      style={[styles.productCard, { backgroundColor: theme.surface, borderColor: theme.border }]}
      onPress={onPress}
      activeOpacity={0.85}
    >
      <View style={[styles.productImageArea, { backgroundColor: tint }]}>
        {optimizedImgUrl ? (
          <Image source={{ uri: optimizedImgUrl }} style={StyleSheet.absoluteFill} contentFit="cover" />
        ) : (
          <Ionicons name="leaf" size={32} color={iconColor} />
        )}
      </View>
      <View style={styles.productCardBody}>
        <Text style={[styles.productName, { color: theme.text }]} numberOfLines={2}>
          {product.name}
        </Text>
        <View style={styles.productPriceRow}>
          <Text style={[styles.productPrice, { color: theme.primary }]}>
            ETB {Number(price).toLocaleString()}
          </Text>
          <Text style={[styles.productUnit, { color: theme.textMuted }]}>/{unit}</Text>
        </View>
      </View>
      <TouchableOpacity
        style={styles.heartBtn}
        onPress={onFavorite}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        accessibilityRole="button"
        accessibilityLabel={isFavorite ? 'Remove favorite product' : 'Save favorite product'}
      >
        <Ionicons
          name={isFavorite ? 'heart' : 'heart-outline'}
          size={18}
          color={isFavorite ? theme.danger : theme.textMuted}
        />
      </TouchableOpacity>
    </TouchableOpacity>
  );
}

// ─── Skeleton ─────────────────────────────────────────────────────────────────

function HomeSkeleton() {
  const theme = useThemeColors();
  const skeletonBg = theme.isDark ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.07)';
  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      {/* header */}
      <View style={[styles.skeletonBar, { backgroundColor: skeletonBg, width: '50%', marginBottom: 20, marginTop: 60 }]} />
      {/* hero */}
      <View style={[styles.skeletonHero, { backgroundColor: skeletonBg }]} />
      {/* chips */}
      <View style={[styles.skeletonRow]}>
        {[1, 2, 3, 4].map((i) => (
          <View key={i} style={[styles.skeletonChip, { backgroundColor: skeletonBg }]} />
        ))}
      </View>
      {/* grid */}
      <View style={styles.skeletonGrid}>
        {[1, 2, 3, 4].map((i) => (
          <View key={i} style={[styles.skeletonCard, { backgroundColor: skeletonBg }]} />
        ))}
      </View>
    </View>
  );
}

// ─── Main Screen ──────────────────────────────────────────────────────────────

export default function BuyerHomeScreen() {
  const theme = useThemeColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user, isAuthenticated } = useAuth();
  const { t } = useLanguage();
  const toast = useToast();
  const autoGeo = useAutoLocationDiscovery();
  const gps = autoGeo.gps;

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [favoriteOverrides, setFavoriteOverrides] = useState<Record<string, boolean>>({});
  const [savedFarmerOverrides, setSavedFarmerOverrides] = useState<Record<string, boolean>>({});

  const fetchHome = useCallback(async (): Promise<HomeData> => {
    let categoriesFallback = false;
    const [catRes, prodRes, farmRes] = await Promise.all([
      buyerApi.categories().catch(() => {
        categoriesFallback = true;
        return null;
      }),
      buyerApi.products({ limit: 8, lat: gps?.latitude, lng: gps?.longitude }).catch(() => null),
      buyerApi.farmers(gps?.latitude, gps?.longitude).catch(() => null),
    ]);

    const rawCats = extractList<CategoryItem | string>(catRes, 'categories', 'data');

    return {
      categories: rawCats,
      categoriesFallback,
      products: extractList<ProductListing>(prodRes, 'products', 'items'),
      farmers: extractList<FarmerSummary>(farmRes, 'farmers'),
    };
  }, [gps?.latitude, gps?.longitude]);

  const { data, loading, refreshing, error, reload, refresh } = useAsyncResource(
    fetchHome,
    'Failed to load marketplace data.'
  );

  const categories = data?.categories ?? [];
  const categoriesFallback = Boolean(data?.categoriesFallback);
  const products = data?.products ?? [];
  const farmers = data?.farmers ?? [];

  const handleToggleFavoriteProduct = useCallback(
    async (product: ProductListing) => {
      if (!isAuthenticated) {
        router.push('/(auth)/login');
        return;
      }
      const prev = favoriteOverrides[product.id] ?? Boolean(product.isFavorite);
      setFavoriteOverrides((curr) => ({ ...curr, [product.id]: !prev }));
      try {
        await buyerApi.toggleFavorite(product.id);
      } catch (err) {
        setFavoriteOverrides((curr) => ({ ...curr, [product.id]: prev }));
        const msg = getErrorMessage(err, 'Could not update favorite product.');
        toast.showToast(msg === 'Could not update favorite product.' ? msg : `Could not update favorite product. ${msg}`, 'error');
      }
    },
    [favoriteOverrides, isAuthenticated, router, toast]
  );

  const handleToggleSavedFarmer = useCallback(
    async (farmer: FarmerSummary) => {
      if (!isAuthenticated) {
        router.push('/(auth)/login');
        return;
      }
      const farmerId = farmer.id || farmer.userId;
      if (!farmerId) return;
      const prev = savedFarmerOverrides[farmerId] ?? Boolean(farmer.isSaved);
      setSavedFarmerOverrides((curr) => ({ ...curr, [farmerId]: !prev }));
      try {
        await buyerApi.toggleSavedFarmer(farmerId);
      } catch (err) {
        setSavedFarmerOverrides((curr) => ({ ...curr, [farmerId]: prev }));
        const msg = getErrorMessage(err, 'Could not update saved farmer.');
        toast.showToast(msg === 'Could not update saved farmer.' ? msg : `Could not update saved farmer. ${msg}`, 'error');
      }
    },
    [savedFarmerOverrides, isAuthenticated, router, toast]
  );

  // Build category chip list from real data
  const categoryNames = useMemo(() => {
    return ['All', ...categories.map((c) => categoryName(c)).filter(Boolean)];
  }, [categories]);

  // Filter products client-side by selected category
  const filteredProducts = useMemo(() => {
    if (selectedCategory === 'All') return products;
    return products.filter((p) => {
      const catStr = productCategoryStr(p) || p.categoryName || '';
      return catStr.toLowerCase().includes(selectedCategory.toLowerCase());
    });
  }, [products, selectedCategory]);

  const firstName = user?.fullName?.split(' ')[0] || 'Guest';
  const heroLabel = gps
    ? 'GPS Active · Nearby Farms'
    : farmers.length > 0
      ? 'Verified Ethiopian Farms'
      : 'AgriMarket Direct';
  const heroHeadline =
    products.length > 0
      ? `${products.length} fresh harvests live`
      : 'Fresh from Ethiopian farms';
  const heroSubtitle = isAuthenticated
    ? `Welcome back, ${firstName}`
    : t('home.guestSubtitle', "Browse freely. Sign in when you're ready to buy.");

  const heroProgress = Math.min(1, Math.max(0.35, products.length / 20));

  if (loading && !data) return <HomeSkeleton />;
  if (error && !data) return <ErrorView message={error} onRetry={reload} />;

  const renderProduct = ({ item, index }: ListRenderItemInfo<ProductListing>) => (
    <ProductCard
      product={item}
      tintIndex={index}
      isFavorite={favoriteOverrides[item.id] ?? Boolean(item.isFavorite)}
      onFavorite={() => void handleToggleFavoriteProduct(item)}
      onPress={() =>
        router.push({
          pathname: '/shared/product/[id]',
          params: { id: item.id },
        })
      }
    />
  );

  const ListFooter = (
    <>
      {farmers.length > 0 && (
        <View style={{ marginTop: Spacing.md, marginBottom: Spacing.sm }}>
          <View style={[styles.sectionHeader, { paddingHorizontal: Spacing.sm }]}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>
              {gps ? 'Nearby Verified Farmers' : 'Featured Farms'}
            </Text>
            <TouchableOpacity onPress={() => router.push('/shared/farmers')}>
              <Text style={[styles.seeAll, { color: theme.primary }]}>See All</Text>
            </TouchableOpacity>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.md, paddingHorizontal: Spacing.sm }}>
            {farmers.slice(0, 6).map((f) => {
              const fId = f.id || f.userId || '';
              const saved = fId ? (savedFarmerOverrides[fId] ?? Boolean(f.isSaved)) : false;
              return (
                <TouchableOpacity
                  key={fId || f.farmName || f.fullName}
                  onPress={() => fId && router.push({ pathname: '/shared/farmer/[id]', params: { id: fId } })}
                  style={[styles.productCard, { width: 170, padding: Spacing.md, backgroundColor: theme.surface, borderColor: theme.border }]}
                >
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <Ionicons name="leaf-outline" size={18} color={theme.primary} />
                    {fId ? (
                      <TouchableOpacity
                        onPress={() => void handleToggleSavedFarmer(f)}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      >
                        <Ionicons name={saved ? 'bookmark' : 'bookmark-outline'} size={16} color={saved ? theme.primary : theme.textMuted} />
                      </TouchableOpacity>
                    ) : null}
                  </View>
                  <Text style={[styles.productName, { color: theme.text }]} numberOfLines={1}>
                    {f.farmName || f.fullName || 'Verified Farm'}
                  </Text>
                  <Text style={[styles.productUnit, { color: theme.textSecondary }]} numberOfLines={1}>
                    {f.locationName || 'Ethiopia'}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      )}
      {!isAuthenticated && (
        <View
          style={[
            styles.guestBanner,
            { backgroundColor: theme.primaryTint, borderColor: theme.borderStrong },
          ]}
        >
          <View style={{ flex: 1 }}>
            <Text style={[styles.guestBannerTitle, { color: theme.text }]}>
              Save items and track orders
            </Text>
            <Text style={[styles.guestBannerSub, { color: theme.textSecondary }]}>
              Create a free account to get started
            </Text>
          </View>
          <TouchableOpacity
            style={[styles.guestSignInBtn, { backgroundColor: theme.primary }]}
            onPress={() => router.push('/(auth)/login')}
          >
            <Text style={[styles.guestSignInText, { color: theme.primaryOnDarkText }]}>
              Sign in
            </Text>
          </TouchableOpacity>
        </View>
      )}
      <View style={{ height: Spacing.xxl * 2 }} />
    </>
  );

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <SidebarDrawer visible={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      {/* ── Static header (does not scroll) ── */}
      <View style={[styles.headerStatic, { paddingTop: insets.top + Spacing.sm, backgroundColor: theme.background }]}>
        {/* Header Row */}
        <View style={styles.headerRow}>
          <TouchableOpacity
            onPress={() => setSidebarOpen(true)}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            style={styles.headerIconBtn}
          >
            <Ionicons name="menu" size={26} color={theme.text} />
          </TouchableOpacity>

          <Text style={[styles.headerTitle, { color: theme.text }]} numberOfLines={1}>
            {isAuthenticated
              ? `${getTimeGreeting()}, ${firstName}`
              : 'AgriMarket'}
          </Text>

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <TouchableOpacity
              onPress={() => router.push('/(buyer)/browse')}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              style={styles.headerIconBtn}
            >
              <Ionicons name="search-outline" size={22} color={theme.text} />
            </TouchableOpacity>
            <LanguageSelector variant="compact" />
            <HeaderNotificationBell compact />
            <HeaderProfileAvatar size={34} />
          </View>
        </View>

        {/* Hero Banner */}
        <View style={[styles.heroBanner, { backgroundColor: theme.isDark ? '#0A2518' : Colors.primaryDark }]}>
          <View style={styles.heroPill}>
            <Ionicons name="location" size={12} color={theme.isDark ? Colors.emeraldLight : '#86EFAC'} />
            <Text style={[styles.heroPillText, { color: theme.isDark ? Colors.emeraldLight : '#86EFAC' }]}>{heroLabel}</Text>
          </View>
          <Text style={[styles.heroHeadline, { color: '#FFFFFF' }]}>{heroHeadline}</Text>
          <Text style={[styles.heroSubtitle, { color: 'rgba(255,255,255,0.75)' }]}>{heroSubtitle}</Text>
          <View style={styles.heroProgressTrack}>
            <View style={[styles.heroProgressFill, { width: `${heroProgress * 100}%`, backgroundColor: theme.isDark ? Colors.emeraldLight : Colors.emerald }]} />
          </View>
        </View>

        {/* Category Chips */}
        {categoriesFallback && (
          <Text style={[styles.productUnit, { color: theme.warning, paddingHorizontal: Spacing.lg, marginBottom: Spacing.xs }]}>
            Categories unavailable right now — showing all fresh harvests.
          </Text>
        )}
        <FlatList
          data={categoryNames}
          horizontal
          showsHorizontalScrollIndicator={false}
          keyExtractor={(item) => item}
          contentContainerStyle={styles.chipList}
          style={{ marginBottom: Spacing.lg }}
          renderItem={({ item }) => {
            const isActive = selectedCategory === item;
            return (
              <TouchableOpacity
                style={[
                  styles.chip,
                  isActive
                    ? { backgroundColor: theme.primary, borderColor: theme.primary }
                    : { backgroundColor: 'transparent', borderColor: theme.border },
                ]}
                onPress={() => setSelectedCategory(item)}
                activeOpacity={0.8}
              >
                <Text
                  style={[
                    styles.chipText,
                    { color: isActive ? theme.primaryOnDarkText : theme.textSecondary },
                  ]}
                >
                  {item}
                </Text>
              </TouchableOpacity>
            );
          }}
        />

        {/* Section Header Row */}
        <View style={[styles.sectionHeader, { paddingHorizontal: Spacing.lg }]}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>
            {selectedCategory === 'All' ? 'Fresh from farms' : selectedCategory}
          </Text>
          <TouchableOpacity onPress={() => router.push('/(buyer)/browse')}>
            <Text style={[styles.seeAll, { color: theme.primary }]}>View All</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* ── Scrollable product grid ── */}
      <FlatList<ProductListing>
        data={filteredProducts}
        numColumns={2}
        keyExtractor={(item) => item.id}
        renderItem={renderProduct}
        ListEmptyComponent={
          <View style={[styles.emptyState, { borderColor: theme.border }]}>
            <Ionicons name="storefront-outline" size={36} color={theme.textMuted} />
            <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
              No products in this category yet
            </Text>
          </View>
        }
        ListFooterComponent={ListFooter}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={theme.primary} />
        }
        contentContainerStyle={styles.productGridContent}
        columnWrapperStyle={styles.productGridRow}
        showsVerticalScrollIndicator={false}
      />
    </View>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  screen: { flex: 1 },

  // Static header container
  headerStatic: {
    paddingHorizontal: Spacing.lg,
    paddingBottom: 0,
  },

  // Header
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.lg,
    paddingTop: Spacing.sm,
  },
  headerIconBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: FontSize.lg + 1,
    fontWeight: '800',
    letterSpacing: -0.3,
    flex: 1,
    textAlign: 'center',
  },

  // Hero banner
  heroBanner: {
    backgroundColor: Colors.primaryDark,
    borderRadius: Radius.xl,
    padding: Spacing.xl,
    marginBottom: Spacing.lg,
    overflow: 'hidden',
  },
  heroPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignSelf: 'flex-start',
    borderRadius: Radius.full,
    paddingHorizontal: Spacing.md,
    paddingVertical: 4,
    marginBottom: Spacing.md,
  },
  heroPillText: {
    color: Colors.emerald,
    fontSize: FontSize.xs,
    fontWeight: '600',
    letterSpacing: 0.3,
  },
  heroHeadline: {
    fontSize: FontSize.xl + 2,
    fontWeight: '800',
    letterSpacing: -0.4,
    marginBottom: 6,
  },
  heroSubtitle: {
    color: 'rgba(255,255,255,0.72)',
    fontSize: FontSize.sm,
    lineHeight: 20,
    marginBottom: Spacing.lg,
  },
  heroProgressTrack: {
    height: 4,
    backgroundColor: 'rgba(255,255,255,0.18)',
    borderRadius: Radius.full,
    overflow: 'hidden',
  },
  heroProgressFill: {
    height: '100%',
    backgroundColor: Colors.emerald,
    borderRadius: Radius.full,
  },

  // Category chips
  chipList: {
    paddingHorizontal: 2,
    gap: Spacing.sm,
  },
  chip: {
    paddingHorizontal: Spacing.md + 2,
    paddingVertical: 7,
    borderRadius: Radius.full,
    borderWidth: 1.5,
  },
  chipText: {
    fontSize: FontSize.xs + 1,
    fontWeight: '600',
    letterSpacing: 0.1,
  },

  // Section header
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.md,
  },
  sectionTitle: {
    fontSize: FontSize.lg,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  seeAll: {
    fontSize: FontSize.xs + 1,
    fontWeight: '700',
  },

  // Product grid (FlatList)
  productGridContent: {
    padding: 8,
  },
  productGridRow: {
    gap: Spacing.md,
    marginBottom: Spacing.md,
  },
  productCard: {
    width: '47.5%',
    borderRadius: Radius.lg,
    borderWidth: 1,
    overflow: 'hidden',
    position: 'relative',
  },
  productImageArea: {
    height: 100,
    alignItems: 'center',
    justifyContent: 'center',
  },
  productCardBody: {
    padding: Spacing.md,
  },
  productName: {
    fontSize: FontSize.sm,
    fontWeight: '700',
    marginBottom: 4,
    lineHeight: 18,
  },
  productPriceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 2,
  },
  productPrice: {
    fontSize: FontSize.sm + 1,
    fontWeight: '800',
  },
  productUnit: {
    fontSize: FontSize.xs,
    fontWeight: '500',
  },
  heartBtn: {
    position: 'absolute',
    top: Spacing.sm,
    right: Spacing.sm,
  },

  // Empty state
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Spacing.xxxl,
    borderWidth: 1,
    borderRadius: Radius.lg,
    borderStyle: 'dashed',
    marginBottom: Spacing.lg,
    gap: Spacing.md,
  },
  emptyText: {
    fontSize: FontSize.sm,
    textAlign: 'center',
  },

  // View All button
  viewAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: Spacing.md,
    borderRadius: Radius.lg,
    borderWidth: 1.5,
    marginBottom: Spacing.lg,
  },
  viewAllText: {
    fontSize: FontSize.sm + 1,
    fontWeight: '700',
  },

  // Guest banner
  guestBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.lg,
    borderRadius: Radius.xl,
    borderWidth: 1,
    marginBottom: Spacing.lg,
  },
  guestBannerTitle: {
    fontSize: FontSize.sm + 1,
    fontWeight: '700',
    marginBottom: 2,
  },
  guestBannerSub: {
    fontSize: FontSize.xs + 1,
  },
  guestSignInBtn: {
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm + 2,
    borderRadius: Radius.full,
  },
  guestSignInText: {
    fontSize: FontSize.sm,
    fontWeight: '800',
  },

  // Skeleton
  skeletonBar: {
    height: 20,
    borderRadius: Radius.md,
    marginHorizontal: Spacing.lg,
  },
  skeletonHero: {
    height: 160,
    borderRadius: Radius.xl,
    marginHorizontal: Spacing.lg,
    marginBottom: Spacing.lg,
  },
  skeletonRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: Spacing.lg,
    marginBottom: Spacing.lg,
  },
  skeletonChip: {
    width: 72,
    height: 32,
    borderRadius: Radius.full,
  },
  skeletonGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.md,
    paddingHorizontal: Spacing.lg,
  },
  skeletonCard: {
    width: '47.5%',
    height: 160,
    borderRadius: Radius.lg,
  },

  // Drawer overlay
  drawerOverlay: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  drawerSheet: {
    width: 300,
    maxWidth: '82%',
    flex: 1,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 20,
    shadowOffset: { width: 4, height: 0 },
    elevation: 20,
  },
  drawerDismissArea: {
    flex: 1,
  },

  // Drawer contents
  drawerLogoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    marginBottom: Spacing.xl,
  },
  drawerLogoLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  drawerLogoIcon: {
    width: 34,
    height: 34,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  drawerLogoText: {
    fontSize: FontSize.lg,
    fontWeight: '800',
    letterSpacing: -0.3,
  },

  drawerSection: {
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.md,
    borderBottomWidth: 1,
    marginBottom: Spacing.sm,
  },
  drawerControl: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: Spacing.sm + 2,
  },
  drawerControlLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  drawerControlLabel: {
    fontSize: FontSize.md,
    fontWeight: '600',
  },
  drawerControlRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  drawerControlValue: {
    fontSize: FontSize.sm,
    fontWeight: '500',
  },

  langDropdown: {
    borderRadius: Radius.md,
    borderWidth: 1,
    marginTop: Spacing.sm,
    overflow: 'hidden',
  },
  langOption: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: Spacing.sm + 2,
    paddingHorizontal: Spacing.md,
    gap: Spacing.sm,
  },
  langOptionLabel: {
    fontSize: FontSize.sm + 1,
    flex: 1,
  },
  langOptionSub: {
    fontSize: FontSize.xs,
  },

  drawerNavSection: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.sm,
    borderBottomWidth: 1,
    paddingBottom: Spacing.md,
  },
  drawerNavItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingVertical: Spacing.md,
  },
  drawerNavLabel: {
    fontSize: FontSize.md,
    fontWeight: '500',
    flex: 1,
  },

  drawerDivider: {
    height: 1,
    marginHorizontal: Spacing.lg,
    marginVertical: Spacing.md,
  },

  drawerAuthSection: {
    paddingHorizontal: Spacing.lg,
    gap: Spacing.md,
  },
  drawerUserRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    marginBottom: Spacing.sm,
  },
  drawerAvatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  drawerAvatarText: {
    fontSize: FontSize.lg,
    fontWeight: '800',
  },
  drawerUserName: {
    fontSize: FontSize.md,
    fontWeight: '700',
  },
  drawerUserRole: {
    fontSize: FontSize.xs + 1,
  },
  drawerPrimaryBtn: {
    height: 46,
    borderRadius: Radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  drawerPrimaryBtnText: {
    fontSize: FontSize.md,
    fontWeight: '800',
  },
  drawerOutlineBtn: {
    height: 46,
    borderRadius: Radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
  },
  drawerOutlineBtnText: {
    fontSize: FontSize.md,
    fontWeight: '700',
  },
});
