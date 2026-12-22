import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { readPluginTranslations } from './plugins.mjs';
import { localeCodes, sourceCatalogs, translationsRoot } from './catalogs.mjs';

const identical = JSON.parse(readFileSync(new URL('./reviewed-identical.json', import.meta.url), 'utf8'));

export const hashSource = (key) => createHash('sha256').update(key).digest('hex').slice(0, 16);
export const placeholders = (text) => [...text.matchAll(/\{([\w]+)(?:\s*[,}])/gu)].map((match) => match[1]).sort().join('|');
export const catalogName = (file) => file.endsWith('/plugin.json') ? `${path.basename(path.dirname(file))}-plugin-i18n` : path.basename(file, '.ts');
export function readTranslations(locale, name) {
  if (name.endsWith('-plugin-i18n')) return readPluginTranslations(locale, name);
  const file = path.join(translationsRoot, locale, `${name}.json`);
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
}

export function diagnoseTranslation(locale, key, entry) {
  if (!entry || typeof entry.text !== 'string' || !entry.text.trim()) return 'MISSING';
  if (entry.text === key && !identical[locale]?.includes(key)) return 'IDENTICAL';
  if (entry.source !== hashSource(key)) return 'STALE';
  if (placeholders(key) !== placeholders(entry.text)) return 'PLACEHOLDER';
  if (key.includes('Do It For Me') && !entry.text.includes('Do It For Me')) return 'GLOSSARY';
  return undefined;
}

export function audit() {
  const catalogs = sourceCatalogs();
  return localeCodes.filter((locale) => locale !== 'en').map((locale) => {
    const issues = [];
    let total = 0;
    for (const { file, messages } of catalogs) {
      const name = catalogName(file);
      const entries = readTranslations(locale, name);
      for (const key of Object.keys(messages)) {
        total++;
        const kind = diagnoseTranslation(locale, key, entries[key]);
        if (kind) issues.push({ kind, catalog: name, key });
      }
      for (const key of Object.keys(entries)) {
        if (!Object.hasOwn(messages, key)) issues.push({ kind: 'OBSOLETE', catalog: name, key });
      }
    }
    return { locale, total, translated: total - issues.filter(({ kind }) => kind !== 'OBSOLETE').length, issues };
  });
}
