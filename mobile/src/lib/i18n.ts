export type SupportedLanguage = 'en' | 'am' | 'om';

export interface LanguageMetadata {
  code: SupportedLanguage;
  label: string;
  nativeLabel: string;
  coverage: 'complete' | 'partial';
  notice?: string;
}

export const SUPPORTED_LANGUAGES: readonly LanguageMetadata[] = [
  {
    code: 'en',
    label: 'English',
    nativeLabel: 'English',
    coverage: 'complete',
  },
  {
    code: 'am',
    label: 'Amharic',
    nativeLabel: 'አማርኛ',
    coverage: 'complete',
    notice: 'Full AgriMarket Ethiopian workflow terminology is localized across Amharic screens.',
  },
  {
    code: 'om',
    label: 'Afaan Oromo',
    nativeLabel: 'Afaan Oromoo',
    coverage: 'complete',
    notice: 'Full AgriMarket Ethiopian workflow terminology is localized across Afaan Oromo screens.',
  },
] as const;

export const DEFAULT_LANGUAGE: SupportedLanguage = 'en';
export const LANGUAGE_CACHE_KEY = 'agrimarket_lang';

const SELECTOR_ORDER: readonly SupportedLanguage[] = ['en', 'om', 'am'];

export function getOrderedLanguages(): LanguageMetadata[] {
  return SELECTOR_ORDER.map(
    (code) => SUPPORTED_LANGUAGES.find((entry) => entry.code === code) || SUPPORTED_LANGUAGES[0]
  );
}

export const EN_DICT = {
  // Navigation
  'nav.home': 'Home',
  'nav.market': 'Market',
  'nav.cart': 'Cart',
  'nav.orders': 'Orders',
  'nav.freight': 'Freight',
  'nav.trips': 'Trips',
  'nav.products': 'Products',
  'nav.saved': 'Saved',
  'nav.profile': 'Profile',
  'nav.dashboard': 'Dashboard',
  'nav.deliveries': 'Deliveries',
  'nav.messages': 'Messages',
  'nav.earnings': 'Earnings',

  // Common actions
  'common.back': 'Back',
  'common.save': 'Save Changes',
  'common.cancel': 'Cancel',
  'common.confirm': 'Confirm',
  'common.retry': 'Retry',
  'common.loading': 'Loading…',
  'common.offline': 'You are currently offline.',
  'common.signOut': 'Sign Out',

  // Auth & onboarding
  'auth.signIn': 'Sign In',
  'auth.createAccount': 'Create Account',
  'auth.phoneOrEmail': 'Phone or Email',
  'auth.password': 'Password',
  'auth.forgotPassword': 'Forgot Password?',
  'auth.browseAsGuest': 'Browse Marketplace as Guest',
  'auth.kycPending': 'KYC Verification Pending',
  'auth.kycVerified': 'Verified Account',

  // Settings & preferences
  'settings.preferencesTitle': 'Language & Notifications',
  'settings.languageLabel': 'Preferred Language',
  'settings.languageHint':
    'Synced cleanly to your AgriMarket profile across English, Amharic, and Afaan Oromo.',
  'settings.smsTitle': 'Order SMS Updates',
  'settings.smsHint':
    'Optional SMS alerts for order updates and delivery progress. Security and OTP SMS are always delivered.',
  'settings.saved': 'Preferences saved to your account.',
  'settings.themeLabel': 'Appearance Theme',

  // Buyer & Checkout
  'buyer.greeting': 'Fresh from Ethiopian farms',
  'buyer.nearbyFarmers': 'Farmers Near You',
  'buyer.mapPreview': 'Nearby Farmers Map Preview',
  'buyer.freshThisWeek': 'Fresh This Week',
  'buyer.recentOrders': 'Recent Orders',
  'buyer.addToCart': 'Add to Cart',
  'checkout.payWithChapa': 'Pay Online via Chapa (Telebirr, CBE Birr, Card)',
  'checkout.cod': 'Cash on Delivery',
  'checkout.retryPayment': 'Retry Payment',
  'checkout.verifyPayment': 'Verify Payment',

  // Guest prompts
  'guest.signInPromptTitle': 'Sign in to continue',
  'guest.signInPromptBody': 'Create an account or sign in to access this feature. Your cart stays saved.',

  // Farmer operations
  'farmer.inventory': 'Harvest Inventory',
  'farmer.addListing': 'New Harvest Listing',
  'farmer.deliveries': 'Deliveries & Inter-City Gate Handovers',
  'farmer.posts': 'Farm Activity Posts',
  'farmer.reviews': 'Customer Reviews & Replies',
  'farmer.earnings': 'Earnings & Direct Withdrawals',

  // Driver & inter-city logistics
  'driver.dutyStatus': 'Duty Availability',
  'driver.pickupChecklist': 'Confirm Produce Pickup',
  'driver.proofOfDelivery': 'Complete Delivery Handover',
  'driver.codReconcile': 'Settle Collected Cash',
  'intercity.hubTitle': 'Inter-City Bulk Freight Hub',
  'intercity.claimShipment': 'Claim Corridor Shipment',

  // Hybrid messaging
  'messaging.title': 'Direct Trade Chat',
  'messaging.liveSocket': 'Live',
  'messaging.syncing': 'Reconnecting…',
  'messaging.paused': 'Paused',
  'messaging.loadOlder': 'Load Older Messages',
  'messaging.placeholder': 'Write a message…',

  // Trust, Ratings, Reports, Location & Legal
  'ratings.title': 'Verified Reviews & Reputation',
  'ratings.rateParticipant': 'Rate or Update Review',
  'reports.submitTitle': 'Submit Moderation Report',
  'location.privacyTitle': 'Location & Privacy Control',
  'location.updateGps': 'Update GPS Position',
  'location.revokeHistory': 'Revoke Location History',
  'legal.title': 'AgriMarket Trust & Legal',
  'legal.privacyPolicy': 'Privacy Policy',
  'legal.termsOfService': 'Terms of Service',
  'legal.about': 'About AgriMarket',
} as const;

export type TranslationKey = keyof typeof EN_DICT;

export const AM_DICT: Record<TranslationKey, string> = {
  // Navigation
  'nav.home': 'መነሻ',
  'nav.market': 'ገበያ',
  'nav.cart': 'ጋሪ',
  'nav.orders': 'ትዕዛዞች',
  'nav.freight': 'ጭነት',
  'nav.trips': 'ጉዞዎች',
  'nav.products': 'ምርቶች',
  'nav.saved': 'የተቀመጡ',
  'nav.profile': 'መገለጫ',
  'nav.dashboard': 'ዳሽቦርድ',
  'nav.deliveries': 'አቅርቦቶች',
  'nav.messages': 'መልዕክቶች',
  'nav.earnings': 'ገቢዎች',

  // Common actions
  'common.back': 'ተመለስ',
  'common.save': 'ለውጦችን አስቀምጥ',
  'common.cancel': 'ሰርዝ',
  'common.confirm': 'አረጋግጥ',
  'common.retry': 'እንደገና ሞክር',
  'common.loading': 'በመጫን ላይ…',
  'common.offline': 'አሁን ከበይነመረብ ውጭ ነዎት።',
  'common.signOut': 'ውጣ',

  // Auth & onboarding
  'auth.signIn': 'ግባ',
  'auth.createAccount': 'መለያ ፍጠር',
  'auth.phoneOrEmail': 'ስልክ ወይም ኢሜይል',
  'auth.password': 'የይለፍ ቃል',
  'auth.forgotPassword': 'የይለፍ ቃል ረስተዋል?',
  'auth.browseAsGuest': 'እንደ እንግዳ ገበያውን ይመልከቱ',
  'auth.kycPending': 'ማረጋገጫ በመጠባበቅ ላይ',
  'auth.kycVerified': 'የተረጋገጠ መለያ',

  // Settings & preferences
  'settings.preferencesTitle': 'ቋንቋ እና ማሳወቂያዎች',
  'settings.languageLabel': 'ተመራጭ ቋንቋ',
  'settings.languageHint': 'በእንግሊዝኛ፣ በአማርኛ እና በአፋን ኦሮሞ ከመለያዎ ጋር ተመሳስሏል።',
  'settings.smsTitle': 'የትዕዛዝ ኤስኤምኤስ ማሳወቂያዎች',
  'settings.smsHint':
    'ለትዕዛዝ እና አቅርቦት አማራጭ ኤስኤምኤስ ይቀበሉ። የደህንነት እና የOTP መልዕክቶች ሁልጊዜ ይላካሉ።',
  'settings.saved': 'ምርጫዎችዎ በመለያዎ ውስጥ ተቀምጠዋል።',
  'settings.themeLabel': 'የገጽታ ቀለም',

  // Buyer & Checkout
  'buyer.greeting': 'ከኢትዮጵያ እርሻዎች በቀጥታ',
  'buyer.nearbyFarmers': 'በአቅራቢያዎ ያሉ ገበሬዎች',
  'buyer.mapPreview': 'የአቅራቢያ ገበሬዎች ካርታ',
  'buyer.freshThisWeek': 'የዚህ ሳምንት ትኩስ ምርቶች',
  'buyer.recentOrders': 'የቅርብ ጊዜ ትዕዛዞች',
  'buyer.addToCart': 'ወደ ጋሪ ጨምር',
  'checkout.payWithChapa': 'በቻፓ በመስመር ላይ ይክፈሉ (ቴሌብር፣ ሲቢኢ ብር፣ ካርድ)',
  'checkout.cod': 'በአቅርቦት ጊዜ ክፍያ',
  'checkout.retryPayment': 'ክፍያ እንደገና ይሞክሩ',
  'checkout.verifyPayment': 'ክፍያን አረጋግጥ',

  // Guest prompts
  'guest.signInPromptTitle': 'ለመቀጠል ይግቡ',
  'guest.signInPromptBody': 'ይህንን አገልግሎት ለማግኘት ይግቡ ወይም ይመዝገቡ። ጋሪዎ ተቀምጧል።',

  // Farmer operations
  'farmer.inventory': 'የምርት ክምችት',
  'farmer.addListing': 'አዲስ ምርት ያስገቡ',
  'farmer.deliveries': 'አቅርቦቶች እና የበር ርክክብ',
  'farmer.posts': 'የእርሻ እንቅስቃሴ ጽሑፎች',
  'farmer.reviews': 'የደንበኛ ግምገማዎች እና ምላሾች',
  'farmer.earnings': 'ገቢ እና ቀጥታ ወጪ',

  // Driver & inter-city logistics
  'driver.dutyStatus': 'የስራ ዝግጁነት',
  'driver.pickupChecklist': 'ምርት መረከብን አረጋግጥ',
  'driver.proofOfDelivery': 'አቅርቦትን አጠናቅቅ',
  'driver.codReconcile': 'የተሰበሰበ ጥሬ ገንዘብ አወራርድ',
  'intercity.hubTitle': 'የከተማ-ለከተማ የጭነት ማዕከል',
  'intercity.claimShipment': 'የጉዞ ጭነት ተቀበል',

  // Hybrid messaging
  'messaging.title': 'ቀጥታ የንግድ ውይይት',
  'messaging.liveSocket': 'ቀጥታ',
  'messaging.syncing': 'በመገናኘት ላይ…',
  'messaging.paused': 'ቆሟል',
  'messaging.loadOlder': 'የቆዩ መልዕክቶችን ጫን',
  'messaging.placeholder': 'መልዕክት ይጻፉ…',

  // Trust, Ratings, Reports, Location & Legal
  'ratings.title': 'የተረጋገጡ ግምገማዎች እና ታማኝነት',
  'ratings.rateParticipant': 'ደረጃ ይስጡ ወይም ያሻሽሉ',
  'reports.submitTitle': 'ጥቆማ ያስገቡ',
  'location.privacyTitle': 'የአካባቢ እና የግላዊነት ቁጥጥር',
  'location.updateGps': 'የGPS አካባቢን አዘምን',
  'location.revokeHistory': 'የአካባቢ ታሪክን ሰርዝ',
  'legal.title': 'አግሪማርኬት እምነት እና ህጋዊ መረጃ',
  'legal.privacyPolicy': 'የግላዊነት ፖሊሲ',
  'legal.termsOfService': 'የአገልግሎት ውል',
  'legal.about': 'ስለ አግሪማርኬት',
};

export const OM_DICT: Record<TranslationKey, string> = {
  // Navigation
  'nav.home': 'Mana',
  'nav.market': 'Gabaa',
  'nav.cart': 'Gaarii',
  'nav.orders': 'Ajaja',
  'nav.freight': 'Fe’umsa',
  'nav.trips': 'Imalawwan',
  'nav.products': 'Oomishaalee',
  'nav.saved': 'Olkaawwaman',
  'nav.profile': 'Piroofaayilii',
  'nav.dashboard': 'Daashboordii',
  'nav.deliveries': 'Geejjiba',
  'nav.messages': 'Ergaawwan',
  'nav.earnings': 'Galii',

  // Common actions
  'common.back': 'Duubatti',
  'common.save': 'Jijjiirama Olkaa’i',
  'common.cancel': 'Haqi',
  'common.confirm': 'Mirkaneessi',
  'common.retry': 'Irra Deebi’ii Yaali',
  'common.loading': 'Fe’amaa jira…',
  'common.offline': 'Yeroo ammaa sarara intarneetii irra hin jirtan.',
  'common.signOut': 'Ba’i',

  // Auth & onboarding
  'auth.signIn': 'Seeni',
  'auth.createAccount': 'Herrega Uumi',
  'auth.phoneOrEmail': 'Bilbila ykn Imeelii',
  'auth.password': 'Jecha Darbii',
  'auth.forgotPassword': 'Jecha Darbii Dagattee?',
  'auth.browseAsGuest': 'Akka Keessummaatti Gabaa Daawwadhu',
  'auth.kycPending': 'Mirkaneessi Eegamaa Jira',
  'auth.kycVerified': 'Herrega Mirkanaa’e',

  // Settings & preferences
  'settings.preferencesTitle': 'Afaaniifi Beeksisa',
  'settings.languageLabel': 'Afaan Filatamaa',
  'settings.languageHint': 'Afaan Ingilizii, Amaariffaafi Afaan Oromootiin herrega keessanitti qindaa’eera.',
  'settings.smsTitle': 'Beeksisa SMS Ajajaa',
  'settings.smsHint':
    'Ergaa SMS ajajaafi geejjibaa filannoo fudhadhaa. Koodiin nageenyaafi OTP yeroo hunda ni ergama.',
  'settings.saved': 'Filannoowwan keessan olkaawwamaniiru.',
  'settings.themeLabel': 'Bifa Fuulaa',

  // Buyer & Checkout
  'buyer.greeting': 'Qonna Itoophiyaa irraa kallattiin',
  'buyer.nearbyFarmers': 'Qonnaan Bultoota Dhiyoo',
  'buyer.mapPreview': 'Kaartaa Qonnaan Bultoota Dhiyoo',
  'buyer.freshThisWeek': 'Oomisha Haaraa Torban Kanaa',
  'buyer.recentOrders': 'Ajajawwan Dhiyoo',
  'buyer.addToCart': 'Gaariitti Dabali',
  'checkout.payWithChapa': 'Chapa’n Online Kaffali (Telebirr, CBE Birr, Kaardii)',
  'checkout.cod': 'Yeroo Dhiyeessii Kaffali',
  'checkout.retryPayment': 'Kaffaltii Irra Deebi’ii Yaali',
  'checkout.verifyPayment': 'Kaffaltii Mirkaneessi',

  // Guest prompts
  'guest.signInPromptTitle': 'Itti fufuuf seenaa',
  'guest.signInPromptBody': 'Tajaajila kana argachuuf seenaa ykn galmaa’aa. Gaariin keessan olkaawwameera.',

  // Farmer operations
  'farmer.inventory': 'Kuusaa Oomishaa',
  'farmer.addListing': 'Oomisha Haaraa Galmeessi',
  'farmer.deliveries': 'Geejjibaafi Kenninsa Karra Qonnaa',
  'farmer.posts': 'Maxxansa Hojii Qonnaa',
  'farmer.reviews': 'Yaada Maammiltootaafi Deebii',
  'farmer.earnings': 'Galii fi Baasii Kallattii',

  // Driver & inter-city logistics
  'driver.dutyStatus': 'Qophii Hojii',
  'driver.pickupChecklist': 'Fuudhaa Oomishaa Mirkaneessi',
  'driver.proofOfDelivery': 'Geejjiba Xumuri',
  'driver.codReconcile': 'Maallaqa Callaa Walitti Qabame Qulleessi',
  'intercity.hubTitle': 'Wiirtuu Fe’umsaa Magaalota Jidduu',
  'intercity.claimShipment': 'Fe’umsa Daandii Fudhadhu',

  // Hybrid messaging
  'messaging.title': 'Marii Daldala Kallattii',
  'messaging.liveSocket': 'Kallattii',
  'messaging.syncing': 'Walitti qabamaa jira…',
  'messaging.paused': 'Dhaabateera',
  'messaging.loadOlder': 'Ergaawwan Duraa Fe’i',
  'messaging.placeholder': 'Ergaa barreessi…',

  // Trust, Ratings, Reports, Location & Legal
  'ratings.title': 'Madaallii Mirkanaa’eefi Amanamummaa',
  'ratings.rateParticipant': 'Madaallii Kenni ykn Fooyyessi',
  'reports.submitTitle': 'Gabaasa Dhiyeessi',
  'location.privacyTitle': 'To’annoo Bakkaafi Iccitii',
  'location.updateGps': 'Bakka GPS Haaromsi',
  'location.revokeHistory': 'Seenaa Bakkaa Haqi',
  'legal.title': 'Amanamummaafi Seera AgriMarket',
  'legal.privacyPolicy': 'Imaammata Iccitii',
  'legal.termsOfService': 'Waliigaltee Tajaajilaa',
  'legal.about': 'Waa’ee AgriMarket',
};

const DICTS: Record<SupportedLanguage, Record<TranslationKey, string>> = {
  en: EN_DICT,
  am: AM_DICT,
  om: OM_DICT,
};

export function normalizeLanguage(value?: string | null): SupportedLanguage {
  if (value === 'am' || value === 'om' || value === 'en') return value;
  return 'en';
}

export function getLanguageMeta(value?: string | null): LanguageMetadata {
  const code = normalizeLanguage(value);
  return SUPPORTED_LANGUAGES.find((entry) => entry.code === code) || SUPPORTED_LANGUAGES[0];
}

export function t(
  lang: SupportedLanguage | string | null | undefined,
  key: TranslationKey | (string & {}),
  fallback?: string
): string {
  const code = normalizeLanguage(lang);
  const dict = DICTS[code] as Record<string, string | undefined>;
  const enDict = EN_DICT as Record<string, string | undefined>;
  return dict[key] ?? enDict[key] ?? fallback ?? String(key);
}
