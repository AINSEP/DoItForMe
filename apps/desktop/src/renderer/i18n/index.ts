import { interpolate as interpolateText } from '@jini-ai/core/text';
import { useI18n, type I18nContextValue } from '@jini-ai/ui';
import { dictionaries } from './dictionaries.ts';
import { pluralMessage, type PluralMessages } from './plurals.ts';
import { fallbackLocale } from './locales.ts';

export type Translate = I18nContextValue['t'];

export function interpolate(template: string, values?: Parameters<Translate>[1]) {
  // Jini looks for own keys and keeps tokens whose values are missing or nullish.
  return interpolateText({ template, vars: values });
}

// Browser transport events can arrive outside the React tree.
export const browserText: Translate = (key, values) => {
  const locale = document.documentElement.lang;
  const selected = Object.hasOwn(dictionaries, locale) ? dictionaries[locale as keyof typeof dictionaries] : undefined;
  return interpolate(selected?.[key] ?? dictionaries[fallbackLocale][key] ?? key, values);
};

export function useFormats() {
  const { locale, t } = useI18n();
  return {
    locale, t,
    plural: (count: number, messages: PluralMessages) => t(pluralMessage(locale, count, messages), { count: new Intl.NumberFormat(locale).format(count) }),
    number: (value: number, options?: Intl.NumberFormatOptions) => new Intl.NumberFormat(locale, options).format(value),
    date: (value: Date | number, options?: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, options).format(value),
    list: (values: readonly string[]) => new Intl.ListFormat(locale).format(values),
  };
}
