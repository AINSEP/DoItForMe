import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const root = path.dirname(fileURLToPath(new URL('../../../../package.json', import.meta.url)));
export const translationsRoot = path.join(root, 'apps/desktop/src/renderer/i18n/translations');
export { localeCodes } from '@difm/contracts';

export function filesIn(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) return ['node_modules', 'dist', '__tests__'].includes(entry.name) ? [] : filesIn(file);
    return [file];
  });
}
