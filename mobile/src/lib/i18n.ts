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
      'Key settings and navigation labels are translated. Other screens fall back to English while Amharic localization expands.',
  },
  {
    code: 'om',
    label: 'Afaan Oromo',
    nativeLabel: 'Afaan Oromoo',
    coverage: 'partial',
    notice:
      'Key settings and navigation labels are translated. Other screens fall back to English while Afaan Oromo localization expands.',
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

const EN_DICT = {
  'nav.home': 'Home',
  'nav.market': 'Market',
  'nav.orders': 'Orders',
  'nav.saved': 'Saved',
  'nav.profile': 'Profile',
  'settings.preferencesTitle': 'Language & Notifications',
  'settings.languageLabel': 'Preferred Language',
  'settings.languageHint':
    'Synced to your AgriMarket account across web and mobile. Amharic and Afaan Oromo are currently in partial preview.',
  'settings.smsTitle': 'Order SMS Updates',
  'settings.smsHint':
    'Optional SMS alerts for order updates and delivery progress. Security and OTP SMS are always delivered.',
  'settings.saved': 'Preferences saved to your account.',
  'checkout.payWithChapa': 'Pay Online via Chapa (Telebirr, CBE Birr, Card)',
  'checkout.cod': 'Cash on Delivery',
  'checkout.retryPayment': 'Retry Payment',
  'guest.signInPromptTitle': 'Sign in to continue',
  'guest.signInPromptBody': 'Create an account or sign in to access this feature. Your cart stays saved.',
} as const;

export type TranslationKey = keyof typeof EN_DICT;

const AM_DICT: Partial<Record<TranslationKey, string>> = {
  'nav.home': 'መነሻ',
  'nav.market': 'ገበያ',
  'nav.orders': 'ትዕዛዞች',
  'nav.saved': 'የተቀመጡ',
  'nav.profile': 'መገለጫ',
  'settings.preferencesTitle': 'ቋንቋ እና ማሳወቂያዎች',
  'settings.languageLabel': 'ተመራጭ ቋንቋ',
  'settings.smsTitle': 'የትዕዛዝ ኤስኤምኤስ ማሳወቂያዎች',
  'settings.smsHint':
    'ለትዕዛዝ እና አቅርቦት አማራጭ ኤስኤምኤስ ይቀበሉ። የደህንነት እና የOTP መልዕክቶች ሁልጊዜ ይላካሉ።',
  'settings.saved': 'ምርጫዎችዎ በመለያዎ ውስጥ ተቀምጠዋል።',
  'checkout.payWithChapa': 'በቻፓ በመስመር ላይ ይክፈሉ (ቴሌብር፣ ሲቢኢ ብር፣ ካርድ)',
  'checkout.cod': 'በአቅርቦት ጊዜ ክፍያ',
  'checkout.retryPayment': 'ክፍያ እንደገና ይሞክሩ',
};

const OM_DICT: Partial<Record<TranslationKey, string>> = {
  'nav.home': 'Mana',
  'nav.market': 'Gabaa',
  'nav.orders': 'Ajaja',
  'nav.saved': 'Olkaawwaman',
  'nav.profile': 'Piroofaayilii',
  'settings.preferencesTitle': 'Afaaniifi Beeksisa',
  'settings.languageLabel': 'Afaan Filatamaa',
  'settings.smsTitle': 'Beeksisa SMS Ajajaa',
  'settings.smsHint':
    'Ergaa SMS ajajaafi geejjibaa filannoo fudhadhaa. Koodiin nageenyaafi OTP yeroo hunda ni ergama.',
  'settings.saved': 'Filannoowwan keessan olkaawwamaniiru.',
  'checkout.payWithChapa': 'Chapa’n Online Kaffali (Telebirr, CBE Birr, Kaardii)',
  'checkout.cod': 'Yeroo Dhiyeessii Kaffali',
  'checkout.retryPayment': 'Kaffaltii Irra Deebi’ii Yaali',
};

const DICTS: Record<SupportedLanguage, Partial<Record<TranslationKey, string>>> = {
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
