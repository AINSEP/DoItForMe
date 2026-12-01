import { createDictionaryTranslator } from '@jini-ai/core/text';
import { en } from './en.ts';

const translate = createDictionaryTranslator({ featureDictionary: { en } });

export function t(key: keyof typeof en, values: Readonly<Record<string, string>> = {}) {
  const locale = document.documentElement.lang.toLowerCase().split('-')[0] || 'en';
  const message = translate({ locale, key });
  return (message === key ? en[key] : message)
    .replace(/\{(\w+)\}/gu, (match, name: string) => values[name] ?? match);
}
