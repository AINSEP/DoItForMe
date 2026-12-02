import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { filesIn, root } from './paths.mjs';

export function pluginSources() {
  return filesIn(path.join(root, 'plugins/agent')).filter((file) => path.basename(file) === 'plugin.json').flatMap((file) => {
    const messages = JSON.parse(readFileSync(file, 'utf8')).extensions?.difm?.i18n;
    if (!messages) return [];
    const english = messages.en ?? Object.fromEntries(Object.keys(messages.es ?? {}).map((key) => [key, key]));
    return [{ file: path.relative(root, file), messages: english }];
  });
}

export function pluginFiles(name) {
  const directory = path.join(root, 'plugins/agent', name.replace(/-plugin-i18n$/u, ''));
  return { manifest: path.join(directory, 'plugin.json'), hashes: path.join(directory, 'i18n-sources.json') };
}

export function readPluginTranslations(locale, name) {
  const files = pluginFiles(name);
  const manifest = JSON.parse(readFileSync(files.manifest, 'utf8'));
  const hashes = existsSync(files.hashes) ? JSON.parse(readFileSync(files.hashes, 'utf8')) : {};
  const messages = manifest.extensions?.difm?.i18n?.[locale] ?? {};
  return Object.fromEntries(Object.entries(messages).map(([key, text]) => [key, { text, source: hashes[locale]?.[key] }]));
}

export function stagePlugin(locale, name, key, entry, staged) {
  const files = pluginFiles(name);
  const manifest = staged.get(files.manifest) ?? JSON.parse(readFileSync(files.manifest, 'utf8'));
  const hashes = staged.get(files.hashes) ?? (existsSync(files.hashes) ? JSON.parse(readFileSync(files.hashes, 'utf8')) : {});
  (manifest.extensions.difm.i18n[locale] ??= {})[key] = entry.text;
  (hashes[locale] ??= {})[key] = entry.source;
  staged.set(files.manifest, manifest);
  staged.set(files.hashes, hashes);
}
