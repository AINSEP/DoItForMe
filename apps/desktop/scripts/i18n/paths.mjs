import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const root = fileURLToPath(new URL('../../../../', import.meta.url));
export const translationsRoot = path.join(root, 'apps/desktop/src/renderer/i18n/translations');
export const localeCodes = ['en', 'es', 'id', 'de', 'zh-CN', 'zh-TW', 'pt-BR', 'ru', 'fa', 'ar', 'ja', 'ko', 'pl', 'hu', 'fr', 'uk', 'tr', 'th', 'it', 'hi', 'ur', 'bn'];

export function filesIn(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) return ['node_modules', 'dist', '__tests__'].includes(entry.name) ? [] : filesIn(file);
    return [file];
  });
}
