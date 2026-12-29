import test from 'node:test';
import assert from 'node:assert/strict';

const memoryStorage = new Map();
if (!globalThis.window) {
  globalThis.window = {
    location: { hostname: 'localhost', protocol: 'http:' },
    localStorage: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => true,
  };
}
if (!globalThis.localStorage) {
  globalThis.localStorage = {
    getItem: (k) => (memoryStorage.has(k) ? memoryStorage.get(k) : null),
    setItem: (k, v) => {
      memoryStorage.set(k, String(v));
    },
    removeItem: (k) => {
      memoryStorage.delete(k);
    },
    clear: () => {
      memoryStorage.clear();
    },
  };
}
globalThis.window.localStorage = globalThis.localStorage;

test('web i18n dictionary handles full English, Amharic, and Afaan Oromo coverage, fallback, and local cache', async () => {
  const {
    SUPPORTED_LANGUAGES,
    normalizeLanguage,
    getLanguageMeta,
    t,
    readCachedLanguage,
    writeCachedLanguage,
  } = await import('../lib/i18n/index.ts');

  assert.deepEqual(
    SUPPORTED_LANGUAGES.map((l) => [l.code, l.coverage]),
    [
      ['en', 'complete'],
      ['am', 'complete'],
      ['om', 'complete'],
    ]
  );
  assert.equal(normalizeLanguage('xx'), 'en');
  assert.equal(getLanguageMeta('en').coverage, 'complete');
  assert.equal(getLanguageMeta('am').coverage, 'complete');
  assert.equal(getLanguageMeta('om').coverage, 'complete');

  assert.equal(t('am', 'settings.title'), 'ቅንብሮች እና ምርጫዎች');
  assert.equal(t('om', 'nav.orders'), 'Ajaja Koo');
  // Unknown keys fall back safely to English rather than breaking or faking translations
  assert.equal(t('am', 'checkout.payWithChapaHint'), 'የቴሌብር፣ CBE ብር እና የባንክ ካርዶች በChapa የተቀመጠ ገጽታ በኩር');
  assert.equal(t('am', 'unlocalized.unknownKey'), 'unlocalized.unknownKey');

  writeCachedLanguage('om');
  assert.equal(readCachedLanguage(), 'om');
});

test('Web LanguageProvider, LanguageSelector, guest localStorage, auth sync, HTML lang, and rollback work cleanly', async () => {
  const React = (await import('react')).default;
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { AuthProvider } = await import('../context/AuthContext.tsx');
  const {
    LanguageProvider,
    useLanguage,
    performWebLanguageChange,
    resolveInitialWebLanguage,
  } = await import('../context/LanguageContext.tsx');
  const { LanguageSelector } = await import('../components/layout/LanguageSelector.tsx');

  if (!globalThis.document) {
    globalThis.document = { documentElement: { lang: 'en' } };
  }

  function ProbeConsumer() {
    const { language, t, orderedLanguages } = useLanguage();
    return React.createElement(
      'div',
      { 'data-lang': language, 'data-labels': orderedLanguages.map((l) => l.nativeLabel).join('|') },
      t('settings.title'),
      ' | ',
      t('orders.trackDelivery')
    );
  }

  // Initial render with missing key fallback + ordered selector labels (English, Afaan Oromoo, አማርኛ)
  const html = renderToStaticMarkup(
    React.createElement(
      AuthProvider,
      null,
      React.createElement(
        LanguageProvider,
        { initialLanguage: 'om' },
        React.createElement(ProbeConsumer, null),
        React.createElement(LanguageSelector, { variant: 'select' }),
        React.createElement(LanguageSelector, { variant: 'pills' })
      )
    )
  );
  assert.match(html, /data-lang="om"/);
  assert.match(html, /data-labels="English\|Afaan Oromoo\|አማርኛ"/);
  assert.match(html, /Qindaa’inaafi Filannoowwan/);
  assert.match(html, /Geejjibsaa Hordofi/);

  // Guest language switch persists locally without hitting API and updates <html lang>
  globalThis.localStorage.clear();
  globalThis.document.documentElement.lang = 'en';
  let localLang = 'en';
  let apiCalls = 0;
  const applyLocal = (lang, persist = true) => {
    localLang = lang;
    if (persist) globalThis.localStorage.setItem('agrimarket_lang', lang);
    globalThis.document.documentElement.lang = lang;
  };

  const guestRes = await performWebLanguageChange({
    next: 'om',
    previous: 'en',
    isAuthenticated: false,
    user: null,
    applyLocal,
    setUser: () => {},
    syncPreference: async () => {
      apiCalls += 1;
      return { success: true };
    },
    isLatestSeq: () => true,
  });
  assert.equal(guestRes.success, true);
  assert.equal(localLang, 'om');
  assert.equal(apiCalls, 0);
  assert.equal(globalThis.document.documentElement.lang, 'om');
  assert.equal(resolveInitialWebLanguage(null), 'om');

  // Authenticated user initializes from user.preferredLanguage and syncs changes
  assert.equal(resolveInitialWebLanguage({ preferredLanguage: 'am' }), 'am');

  let updatedUser = null;
  const authRes = await performWebLanguageChange({
    next: 'am',
    previous: 'om',
    isAuthenticated: true,
    user: { id: 'u1', fullName: 'Buyer One', phone: '+251911000001', email: null, role: 'BUYER', isVerified: true, preferredLanguage: 'om' },
    applyLocal,
    setUser: (u) => {
      updatedUser = u;
    },
    syncPreference: async (payload) => {
      apiCalls += 1;
      return {
        success: true,
        data: {
          id: 'u1',
          fullName: 'Buyer One',
          phone: '+251911000001',
          email: null,
          role: 'BUYER',
          isVerified: true,
          preferredLanguage: payload.preferredLanguage,
        },
      };
    },
    isLatestSeq: () => true,
  });
  assert.equal(authRes.success, true);
  assert.equal(apiCalls, 1);
  assert.equal(localLang, 'am');
  assert.equal(globalThis.document.documentElement.lang, 'am');
  assert.equal(updatedUser?.preferredLanguage, 'am');

  // Rollback if preference API fails
  const failRes = await performWebLanguageChange({
    next: 'om',
    previous: 'am',
    isAuthenticated: true,
    user: updatedUser,
    applyLocal,
    setUser: () => {},
    syncPreference: async () => ({ success: false, error: 'Network down' }),
    isLatestSeq: () => true,
  });
  assert.equal(failRes.success, false);
  assert.equal(failRes.language, 'am');
  assert.equal(localLang, 'am');
  assert.equal(globalThis.document.documentElement.lang, 'am');
});

test('sanitizeRedirectPath and getDashboardRouteForUser preserve safe buyer checkout intents and block open redirects', async () => {
  const { sanitizeRedirectPath, getDashboardRouteForUser } = await import('../lib/auth.ts');

  assert.equal(sanitizeRedirectPath('https://evil.example/phish'), null);
  assert.equal(sanitizeRedirectPath('//evil.example/phish'), null);
  assert.equal(sanitizeRedirectPath('/login?next=/dashboard'), null);
  assert.equal(sanitizeRedirectPath('/dashboard/buyer?checkout=true'), '/dashboard/buyer?checkout=true');

  assert.equal(
    getDashboardRouteForUser({ role: 'BUYER', onboardingStatus: 'PENDING_ROLE' }, '/dashboard/buyer?checkout=true'),
    '/onboarding/select-role?redirect=%2Fdashboard%2Fbuyer%3Fcheckout%3Dtrue'
  );
  assert.equal(
    getDashboardRouteForUser({ role: 'BUYER', onboardingStatus: 'COMPLETED' }, '/dashboard/buyer?checkout=true'),
    '/dashboard/buyer?checkout=true'
  );
  assert.equal(
    getDashboardRouteForUser({ role: 'FARMER', onboardingStatus: 'IN_PROGRESS' }, '/dashboard/buyer'),
    '/onboarding/farmer'
  );
});

test('Landing Hero multi-product trends, CommunityImpact (#about / Our Impact), and CtaBanner Learn More render cleanly', async () => {
  const React = (await import('react')).default;
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { Hero } = await import('../components/landing/Hero.tsx');
  const { CommunityImpact } = await import('../components/landing/CommunityImpact.tsx');
  const { CtaBanner } = await import('../components/landing/CtaBanner.tsx');

  const heroHtml = renderToStaticMarkup(
    React.createElement(Hero, {
      trendingProducts: [
        {
          listingId: 'prod-1',
          productName: 'Red Tomatoes',
          categoryName: 'Vegetables',
          unit: 'kg',
          minPrice: 45,
          maxPrice: 60,
          listingsCount: 4,
          orderCount: 12,
          cityName: 'Bishoftu',
          qualityGrade: 'A',
        },
        {
          listingId: 'prod-2',
          productName: 'Red Onions',
          categoryName: 'Vegetables',
          unit: 'kg',
          minPrice: 70,
          maxPrice: 85,
          listingsCount: 3,
          orderCount: 8,
          cityName: 'Adama',
          qualityGrade: 'A',
        },
        {
          listingId: 'prod-3',
          productName: 'White Teff',
          categoryName: 'Grains',
          unit: 'quintal',
          minPrice: 9200,
          maxPrice: 9600,
          listingsCount: 2,
          orderCount: 5,
          cityName: 'Hawassa',
          qualityGrade: 'A',
        },
      ],
      onSelectSuggestion: () => {},
      onExploreClick: () => {},
      onStartSellingClick: () => {},
    })
  );

  assert.match(heroHtml, /Live Market Trends/);
  assert.match(heroHtml, /Red Tomatoes/);
  assert.match(heroHtml, /4 live/);
  assert.match(heroHtml, /hero_farm_bg\.jpg/);
  assert.ok(!heroHtml.includes('stats_farm_bg_clean.jpg'), 'Blurry valley backdrop box should be removed behind hero cutout');
  assert.ok(!heroHtml.includes('heroRibbonGrad'), 'Extra yellow/green color stripe behind cutout should be removed');
  assert.ok(!heroHtml.includes('Previous trending product'), 'Chevrons should be removed from auto-sliding trend card');
  assert.ok(!heroHtml.includes('animate-pulse'), 'Animated dot should be removed from Live badge');
  assert.ok(!heroHtml.includes('>Listing<'), 'Listing link button should be removed from trend card');
  assert.ok(!heroHtml.includes('>EN<'), 'Extra language selector must not be added inside Hero visual');

  const noDemandTrendsHtml = renderToStaticMarkup(
    React.createElement(Hero, {
      trendingProducts: [
        {
          listingId: 'prod-1',
          productName: 'Teff',
          categoryName: 'Grains',
          unit: 'kg',
          minPrice: 120,
          maxPrice: 120,
          listingsCount: 2,
          orderCount: 0,
          trendSignal: 'Multi-Farm Supply',
          cityName: 'Addis Ababa',
          qualityGrade: 'A',
        },
        {
          listingId: 'prod-2',
          productName: 'Green Peppers',
          categoryName: 'Vegetables',
          unit: 'kg',
          minPrice: 75,
          maxPrice: 75,
          listingsCount: 1,
          orderCount: 0,
          trendSignal: 'Fresh Harvest',
          cityName: 'Hawassa',
          qualityGrade: 'A',
        },
      ],
      onSelectSuggestion: () => {},
      onExploreClick: () => {},
      onStartSellingClick: () => {},
    })
  );
  assert.match(noDemandTrendsHtml, /Fresh Market Watch/);
  assert.match(noDemandTrendsHtml, /Multi-Farm Supply/);

  const emptyTrendsHtml = renderToStaticMarkup(
    React.createElement(Hero, {
      trendingProducts: [],
      featuredMarketPrice: null,
      overviewLoading: false,
      onSelectSuggestion: () => {},
      onExploreClick: () => {},
      onStartSellingClick: () => {},
    })
  );
  assert.match(emptyTrendsHtml, /Verified Harvest Catalog/);

  const aboutHtml = renderToStaticMarkup(
    React.createElement(CommunityImpact, {
      stats: {
        verifiedFarmersCount: 28,
        activeBuyersCount: 140,
        activeCitiesCount: 7,
        totalProductsCount: 95,
        deliverySuccessRatePct: 98,
        finishedDeliveriesCount: 50,
      },
      cities: [
        {
          id: 'c1',
          name: 'Addis Ababa',
          region: 'Addis Ababa',
          latitude: 9.03,
          longitude: 38.74,
          activeFarmersCount: 12,
        },
      ],
      onLearnMore: () => {},
    })
  );

  assert.match(aboutHtml, /About AgriMarket/);
  assert.match(aboutHtml, /Our Impact/);
  assert.match(aboutHtml, /Direct Farm-Gate Value/);
  assert.match(aboutHtml, /Read Full About/);

  const ctaHtml = renderToStaticMarkup(
    React.createElement(CtaBanner, {
      onGetStarted: () => {},
    })
  );

  assert.match(ctaHtml, /Get Started/);
  assert.match(ctaHtml, /Learn More/);
  assert.match(ctaHtml, /href="\/about"/);
});

test('CategoryManagementPanel, ShopByCategory, and Header render category governance and navigation links', async () => {
  const React = (await import('react')).default;
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { AppRouterContext } = await import('next/dist/shared/lib/app-router-context.shared-runtime.js');
  const { PathnameContext } = await import('next/dist/shared/lib/hooks-client-context.shared-runtime.js');
  const { AuthProvider } = await import('../context/AuthContext.tsx');
  const { CartProvider } = await import('../context/CartContext.tsx');
  const { LanguageProvider } = await import('../context/LanguageContext.tsx');
  const { ThemeProvider } = await import('../context/ThemeContext.tsx');
  const { CategoryManagementPanel } = await import('../components/admin/CategoryManagementPanel.tsx');
  const { ShopByCategory } = await import('../components/landing/ShopByCategory.tsx');
  const { Header } = await import('../components/layout/Header.tsx');

  const adminHtml = renderToStaticMarkup(
    React.createElement(CategoryManagementPanel, { mode: 'admin' })
  );
  assert.match(adminHtml, /Marketplace Categories/);
  assert.match(adminHtml, /Add Category/);
  assert.match(adminHtml, /Active Storefront/);

  const superHtml = renderToStaticMarkup(
    React.createElement(CategoryManagementPanel, { mode: 'superadmin' })
  );
  assert.match(superHtml, /Marketplace Categories/);
  assert.match(superHtml, /Live Active Listings/);

  const shopCategoryHtml = renderToStaticMarkup(
    React.createElement(ShopByCategory, {
      selectedCategory: 'all',
      onSelectCategory: () => {},
    })
  );
  assert.match(shopCategoryHtml, /Shop by Category/);
  assert.match(shopCategoryHtml, /Open Marketplace Sidebar/);
  assert.match(shopCategoryHtml, /href="\/products"/);

  const mockRouter = {
    back: () => {},
    forward: () => {},
    refresh: () => {},
    push: () => {},
    replace: () => {},
    prefetch: () => Promise.resolve(),
  };

  const headerHtml = renderToStaticMarkup(
    React.createElement(
      AppRouterContext.Provider,
      { value: mockRouter },
      React.createElement(
        PathnameContext.Provider,
        { value: '/about' },
        React.createElement(
          ThemeProvider,
          null,
          React.createElement(
            AuthProvider,
            null,
            React.createElement(
              LanguageProvider,
              null,
              React.createElement(
                CartProvider,
                null,
                React.createElement(Header, {})
              )
            )
          )
        )
      )
    )
  );
  assert.match(headerHtml, /AgriMarket/);
  assert.match(headerHtml, /Marketplace/);
  assert.match(headerHtml, /Farmers/);
  assert.match(headerHtml, /About/);

  const { AuthSplitLayout } = await import('../components/auth/AuthSplitLayout.tsx');
  const loginSplitHtml = renderToStaticMarkup(
    React.createElement(
      AuthProvider,
      null,
      React.createElement(
        LanguageProvider,
        null,
        React.createElement(
          ThemeProvider,
          null,
          React.createElement(
            AuthSplitLayout,
            {
              imageSide: 'left',
              headlineTop: 'Welcome back to',
              headlineHighlight: 'marketplace.',
              tagline: 'Fresh produce.',
            },
            React.createElement('div', null, 'Sign in form')
          )
        )
      )
    )
  );
  assert.match(loginSplitHtml, /hero_farm_bg\.jpg/);
  assert.match(loginSplitHtml, /lg:order-1/);
  assert.match(loginSplitHtml, /object-contain/);
});

test('VerifiedFarmerCard, VerifiedFarmers, ProductShowcaseCard, and distance range helpers render real data cleanly', async () => {
  const React = (await import('react')).default;
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { AppRouterContext } = await import('next/dist/shared/lib/app-router-context.shared-runtime.js');
  const { formatDistanceRangeKm, formatProductLocationRange } = await import('../lib/distance.ts');
  const { VerifiedFarmers } = await import('../components/landing/VerifiedFarmers.tsx');
  const { ProductShowcaseCard } = await import('../components/marketplace/ProductShowcaseCard.tsx');
  const { AuthProvider } = await import('../context/AuthContext.tsx');
  const { LanguageProvider } = await import('../context/LanguageContext.tsx');

  const mockRouter = {
    back: () => {},
    forward: () => {},
    refresh: () => {},
    push: () => {},
    replace: () => {},
    prefetch: () => Promise.resolve(),
  };

  assert.equal(formatDistanceRangeKm(0.9), '0–1 km');
  assert.equal(formatDistanceRangeKm(1.7), '1–2 km');
  assert.equal(formatDistanceRangeKm(2.1), '2–5 km');
  assert.equal(formatDistanceRangeKm(12.4), '10–25 km');
  assert.equal(
    formatProductLocationRange({ originCity: 'Addis Ababa', distanceKm: 0.9 }),
    'Addis Ababa (0–1 km)'
  );

  const farmersHtml = renderToStaticMarkup(
    React.createElement(
      AppRouterContext.Provider,
      { value: mockRouter },
      React.createElement(
        AuthProvider,
        null,
        React.createElement(
          LanguageProvider,
          null,
          React.createElement(VerifiedFarmers, {
            cities: [{ id: 'c1', name: 'Addis Ababa', latitude: 9.0125, longitude: 38.7636 }],
            initialFarmers: [
              {
                id: 'f1',
                name: 'Abebe Kebede',
                farmName: 'Sheger Fresh Valley Farm',
                isVerified: true,
                locationName: 'Addis Ababa',
                distanceKm: 1.7,
                distanceRangeDisplay: '1–2 km',
                rating: 4.8,
                reviewsCount: 124,
                productsList: ['Tomatoes', 'Potatoes', 'Cabbage', 'Spinach'],
                productThumbnails: [
                  { id: 'p1', name: 'Tomatoes', imageUrl: 'https://res.cloudinary.com/vz7jwzu6/image/upload/v1798530998/agrimarket/products/seed_tomatoes.jpg' },
                  { id: 'p2', name: 'Potatoes', imageUrl: 'https://res.cloudinary.com/vz7jwzu6/image/upload/v1798530999/agrimarket/products/seed_potatoes.jpg' },
                  { id: 'p3', name: 'Vegetables', imageUrl: 'https://res.cloudinary.com/vz7jwzu6/image/upload/v1798530997/agrimarket/categories/seed_vegetables.jpg' },
                ],
                activeProductsCount: 4,
                priceRangeDisplay: 'ETB 35 - 60/kg',
                avatarUrl: null,
              },
              {
                id: 'f2',
                name: 'Zero Rating Farm',
                farmName: 'Mojo Highland Growers',
                isVerified: true,
                locationName: 'Ethiopia',
                distanceKm: 2.1,
                distanceRangeDisplay: '2–5 km',
                rating: 0,
                reviewsCount: 0,
                productsList: [],
                productThumbnails: [],
                activeProductsCount: 0,
                priceRangeDisplay: 'Price unavailable',
                avatarUrl: null,
              },
            ],
          })
        )
      )
    )
  );
  assert.match(farmersHtml, /Verified Farmers/);
  assert.match(farmersHtml, /Sheger Fresh Valley Farm/);
  assert.match(farmersHtml, /1–2 km · Addis Ababa/);
  assert.match(farmersHtml, /\+1/);
  assert.match(farmersHtml, /ETB 35 - 60\/kg/);
  assert.match(farmersHtml, /Talk with Farmer/);
  assert.match(farmersHtml, /Near Me/);
  assert.match(farmersHtml, /No ratings yet/);
  assert.match(farmersHtml, /Price unavailable/);

  const productHtml = renderToStaticMarkup(
    React.createElement(ProductShowcaseCard, {
      product: {
        id: 'prod-100',
        name: 'Fresh Red Tomatoes',
        farmerId: 'f1',
        farmerName: 'Abebe Kebede',
        farmName: 'Sheger Fresh Valley Farm',
        categoryName: 'Vegetables',
        description: 'Sun-ripened organic highland tomatoes.',
        pricePerUnit: 120,
        unit: 'box',
        stockQuantity: 100,
        minOrderQty: 2,
        qualityGrade: 'A',
        farmerVerified: true,
        distanceKm: 0.9,
        rating: 4.8,
        reviewsCount: 124,
        imageUrl: 'https://res.cloudinary.com/vz7jwzu6/image/upload/v1798530998/agrimarket/products/seed_tomatoes.jpg',
        intercityEligible: true,
        originCity: 'Addis Ababa',
      },
      onCardClick: () => {},
      onAddToCart: () => {},
      onBuyNow: () => {},
    })
  );
  const noImgProductHtml = renderToStaticMarkup(
    React.createElement(ProductShowcaseCard, {
      product: {
        id: 'prod-101',
        name: 'Fresh Red Onions',
        farmerId: 'f1',
        farmerName: 'Abebe Kebede',
        farmName: 'Sheger Fresh Valley Farm',
        categoryName: 'Vegetables',
        pricePerUnit: 45,
        unit: 'kg',
        stockQuantity: 10,
        rating: 0,
        reviewsCount: 0,
        imageUrl: null,
      },
      onCardClick: () => {},
      onAddToCart: () => {},
      onBuyNow: () => {},
    })
  );
  assert.match(noImgProductHtml, /Fresh Produce/);
  assert.doesNotMatch(noImgProductHtml, /cat_vegetables\.jpg|prod_tomatoes\.jpg/);
  assert.match(productHtml, /Fresh Red Tomatoes/);
  assert.match(productHtml, /ETB 120/);
  assert.match(productHtml, /\/box/);
  assert.match(productHtml, /Details/);
  assert.match(productHtml, /aria-expanded="false"/);
  assert.match(productHtml, /Add to Cart/);
  assert.match(productHtml, /Buy Now/);
  assert.doesNotMatch(productHtml, /Addis Ababa \(0–1 km\)/);
  assert.doesNotMatch(productHtml, /Stock:/);
  assert.doesNotMatch(productHtml, /Sheger Fresh Valley Farm/);

  const { HowItWorks } = await import('../components/landing/HowItWorks.tsx');
  const { ConnectAcrossCities } = await import('../components/landing/ConnectAcrossCities.tsx');
  const fs = await import('node:fs/promises');
  const path = await import('node:path');

  const howHtml = renderToStaticMarkup(
    React.createElement(HowItWorks, { onExploreProducts: () => {} })
  );
  assert.match(howHtml, /how_it_works_illustration_hd\.png/);
  assert.doesNotMatch(howHtml, /bg-white\/40/);

  const intercityHtml = renderToStaticMarkup(
    React.createElement(ConnectAcrossCities, {})
  );
  assert.match(intercityHtml, /intercity_route_map_hd\.png/);
  assert.doesNotMatch(intercityHtml, /bg-white\/40/);

  for (const relPath of [
    'src/app/page.tsx',
    'src/app/farmers/page.tsx',
    'src/app/products/page.tsx',
    'src/app/dashboard/buyer/page.tsx',
  ]) {
    const src = await fs.readFile(path.resolve(relPath), 'utf8');
    assert.doesNotMatch(src, /NearestFarmersPopup/);
  }
});
