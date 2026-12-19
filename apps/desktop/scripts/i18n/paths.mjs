import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const root = fileURLToPath(new URL('../../../../', import.meta.url));
export const translationsRoot = path.join(root, 'apps/desktop/src/renderer/i18n/translations');
export { localeCodes } from '../../../../packages/contracts/src/i18n/locales.ts';

export function filesIn(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) return ['node_modules', 'dist', '__tests__'].includes(entry.name) ? [] : filesIn(file);
    return [file];
  });
}
