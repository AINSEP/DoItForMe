// Matches Tovu's ADMIN_LOCALES ordering and native labels.
export const locales = {
  en: 'English', es: 'Español', id: 'Bahasa Indonesia', de: 'Deutsch',
  'zh-CN': '简体中文', 'zh-TW': '繁體中文', 'pt-BR': 'Português (Brasil)',
  ru: 'Русский', fa: 'فارسی', ar: 'العربية', ja: '日本語', ko: '한국어',
  pl: 'Polski', hu: 'Magyar', fr: 'Français', uk: 'Українська', tr: 'Türkçe',
  th: 'ภาษาไทย', it: 'Italiano', hi: 'हिन्दी', ur: 'اردو', bn: 'বাংলা',
} as const;
export type AppLocale = keyof typeof locales;
export type LocalePreference = 'system' | AppLocale;
export const localeCodes = Object.keys(locales) as AppLocale[];
