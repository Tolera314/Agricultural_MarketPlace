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
    coverage: 'partial',
    notice:
      'Buyer portal navigation and key settings are translated. Remaining marketplace screens fall back to English while full Amharic localization continues.',
  },
  {
    code: 'om',
    label: 'Afaan Oromo',
    nativeLabel: 'Afaan Oromoo',
    coverage: 'partial',
    notice:
      'Buyer portal navigation and key settings are translated. Remaining marketplace screens fall back to English while full Afaan Oromo localization continues.',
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

const EN_DICTIONARY = {
  'nav.overview': 'Overview',
  'nav.products': 'Marketplace',
  'nav.farmers': 'Farmers',
  'nav.orders': 'My Orders',
  'nav.favorites': 'Saved',
  'nav.addresses': 'Addresses',
  'nav.messages': 'Messages',
  'nav.profile': 'My Profile',
  'nav.settings': 'Settings',
  'nav.signOut': 'Sign Out',
  'nav.signOutAll': 'Sign Out All Devices',
  'settings.title': 'Settings & Preferences',
  'settings.subtitle': 'Manage your language, notifications, and account security across web and mobile.',
  'settings.languageTitle': 'Preferred Language',
  'settings.languageHint':
    'Saved to your AgriMarket account and synced across web and mobile. Amharic and Afaan Oromo are currently in partial preview for core buyer portal controls.',
  'settings.languageBadgeComplete': 'Full',
  'settings.languageBadgePartial': 'Preview',
  'settings.smsTitle': 'Order SMS Updates',
  'settings.smsDescription':
    'Receive optional SMS alerts for order confirmations, dispatches, and deliveries. Essential security and OTP codes are always sent.',
  'settings.saved': 'Preferences saved to your account.',
  'settings.saveError': 'Could not save preferences. Please try again.',
  'settings.securityTitle': 'Account Sessions',
  'settings.securityDescription': 'Sign out from this device or revoke active sessions on all devices.',
  'profile.title': 'Buyer Profile',
  'profile.subtitle': 'Keep your contact details, password, and default delivery hub up to date.',
  'profile.fullName': 'Full Name',
  'profile.phone': 'Phone Number',
  'profile.email': 'Email Address',
  'profile.city': 'City / Hub',
  'profile.saveChanges': 'Save Profile',
  'profile.passwordTitle': 'Change Password',
  'profile.currentPassword': 'Current Password',
  'profile.newPassword': 'New Password',
  'profile.confirmPassword': 'Confirm New Password',
  'profile.updatePassword': 'Update Password',
  'checkout.title': 'Checkout',
  'checkout.payWithChapa': 'Pay Online via Chapa',
  'checkout.payWithChapaHint': 'Telebirr, CBE Birr, and Bank Cards via Chapa hosted checkout',
  'checkout.cod': 'Cash on Delivery',
  'checkout.codHint': 'Available for eligible local deliveries',
  'checkout.retryPayment': 'Retry Payment',
  'orders.title': 'My Orders',
  'orders.verifyWeight': 'Verify Scale Weight',
  'orders.cancelOrder': 'Cancel Order',
  'orders.reportIssue': 'Report Issue',
  'orders.trackDelivery': 'Track Delivery',
  'common.loading': 'Loading...',
  'common.save': 'Save',
  'common.cancel': 'Cancel',
} as const;

export type TranslationKey = keyof typeof EN_DICTIONARY;
export type TranslationDictionary = Record<TranslationKey, string>;

const AM_DICTIONARY: Partial<TranslationDictionary> = {
  'nav.overview': 'አጠቃላይ እይታ',
  'nav.products': 'ገበያ',
  'nav.farmers': 'ገበሬዎች',
  'nav.orders': 'ትዕዛዞቼ',
  'nav.favorites': 'የተቀመጡ',
  'nav.addresses': 'አድራሻዎች',
  'nav.messages': 'መልዕክቶች',
  'nav.profile': 'መገለጫዬ',
  'nav.settings': 'ቅንብሮች',
  'nav.signOut': 'ውጣ',
  'nav.signOutAll': 'ከሁሉም መሳሪያዎች ውጣ',
  'settings.title': 'ቅንብሮች እና ምርጫዎች',
  'settings.subtitle': 'ቋንቋዎን፣ ማሳወቂያዎችን እና የመለያ ደህንነትዎን በድር እና በሞባይል ያቀናብሩ።',
  'settings.languageTitle': 'ተመራጭ ቋንቋ',
  'settings.languageBadgeComplete': 'ሙሉ',
  'settings.languageBadgePartial': 'ቅድመ-እይታ',
  'settings.smsTitle': 'የትዕዛዝ ኤስኤምኤስ ማሳወቂያዎች',
  'settings.smsDescription':
    'ለትዕዛዝ ማረጋገጫ እና አቅርቦት አማራጭ ኤስኤምኤስ ይቀበሉ። አስፈላጊ የደህንነት እና የOTP መልዕክቶች ሁልጊዜ ይላካሉ።',
  'settings.saved': 'ምርጫዎችዎ በመለያዎ ውስጥ ተቀምጠዋል።',
  'settings.saveError': 'ምርጫዎችዎን ማስቀመጥ አልተቻለም። እባክዎ እንደገና ይሞክሩ።',
  'settings.securityTitle': 'የመለያ ክፍለ-ጊዜዎች',
  'profile.title': 'የገዢ መገለጫ',
  'profile.fullName': 'ሙሉ ስም',
  'profile.phone': 'ስልክ ቁጥር',
  'profile.email': 'ኢሜይል',
  'profile.city': 'ከተማ',
  'profile.saveChanges': 'መገለጫ አስቀምጥ',
  'profile.passwordTitle': 'የይለፍ ቃል ቀይር',
  'checkout.title': 'ክፍያ',
  'checkout.payWithChapa': 'በቻፓ በመስመር ላይ ይክፈሉ',
  'checkout.cod': 'በአቅርቦት ጊዜ ክፍያ',
  'checkout.retryPayment': 'ክፍያ እንደገና ይሞክሩ',
  'orders.title': 'ትዕዛዞቼ',
  'common.save': 'አስቀምጥ',
  'common.cancel': 'ሰርዝ',
};

const OM_DICTIONARY: Partial<TranslationDictionary> = {
  'nav.overview': 'Cuunfaa',
  'nav.products': 'Gabaa',
  'nav.farmers': 'Qonnaan Bultoota',
  'nav.orders': 'Ajaja Koo',
  'nav.favorites': 'Olkaawwaman',
  'nav.addresses': 'Teessoo',
  'nav.messages': 'Ergaawwan',
  'nav.profile': 'Piroofaayilii Koo',
  'nav.settings': 'Qindaa’ina',
  'nav.signOut': 'Ba’i',
  'nav.signOutAll': 'Meeshaalee Hundarraa Ba’i',
  'settings.title': 'Qindaa’inaafi Filannoowwan',
  'settings.subtitle': 'Afaan, beeksisaafi nageenya herrega keessanii weebiifi moobaayilii irratti to’adhaa.',
  'settings.languageTitle': 'Afaan Filatamaa',
  'settings.languageBadgeComplete': 'Guutuu',
  'settings.languageBadgePartial': 'Mul’ata Duraa',
  'settings.smsTitle': 'Beeksisa SMS Ajajaa',
  'settings.smsDescription':
    'Mirkaneessa ajajaafi geejjibaaf ergaa SMS filannoo fudhadhaa. Koodiin nageenyaafi OTP yeroo hunda ni ergama.',
  'settings.saved': 'Filannoowwan keessan herrega keessan irratti olkaawwamaniiru.',
  'settings.saveError': 'Filannoowwan olkaa’uun hin danda’amne. Maaloo irra deebi’aa yaalaa.',
  'settings.securityTitle': 'Yeroo Seeninsa Herregaa',
  'profile.title': 'Piroofaayilii Bitaa',
  'profile.fullName': 'Maqaa Guutuu',
  'profile.phone': 'Lakkoofsa Bilbilaa',
  'profile.email': 'Imeelii',
  'profile.city': 'Magaalaa',
  'profile.saveChanges': 'Piroofaayilii Olkaa’i',
  'profile.passwordTitle': 'Jecha Icciitii Jijjiiri',
  'checkout.title': 'Kaffaltii',
  'checkout.payWithChapa': 'Chapa’n Tooytaa Online Kaffali',
  'checkout.cod': 'Yeroo Dhiyeessii Kaffali',
  'checkout.retryPayment': 'Kaffaltii Irra Deebi’ii Yaali',
  'orders.title': 'Ajaja Koo',
  'common.save': 'Olkaa’i',
  'common.cancel': 'Haqi',
};

const DICTIONARIES: Record<SupportedLanguage, Partial<TranslationDictionary>> = {
  en: EN_DICTIONARY,
  am: AM_DICTIONARY,
  om: OM_DICTIONARY,
};

export function normalizeLanguage(value?: string | null): SupportedLanguage {
  if (value === 'am' || value === 'om' || value === 'en') return value;
  return DEFAULT_LANGUAGE;
}

export function getLanguageMeta(lang?: string | null): LanguageMetadata {
  const code = normalizeLanguage(lang);
  return SUPPORTED_LANGUAGES.find((entry) => entry.code === code) || SUPPORTED_LANGUAGES[0];
}

export function t(
  lang: SupportedLanguage | string | null | undefined,
  key: TranslationKey | (string & {}),
  fallback?: string
): string {
  const code = normalizeLanguage(lang);
  const dict = DICTIONARIES[code] as Record<string, string | undefined>;
  const enDict = EN_DICTIONARY as Record<string, string | undefined>;
  return dict[key] ?? enDict[key] ?? fallback ?? String(key);
}

export function readCachedLanguage(): SupportedLanguage {
  if (typeof window === 'undefined') return DEFAULT_LANGUAGE;
  try {
    return normalizeLanguage(window.localStorage.getItem(LANGUAGE_CACHE_KEY));
  } catch {
    return DEFAULT_LANGUAGE;
  }
}

export function writeCachedLanguage(lang: SupportedLanguage): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LANGUAGE_CACHE_KEY, normalizeLanguage(lang));
  } catch {
    // Optional UX cache only; backend UserProfile remains source of truth.
  }
}
