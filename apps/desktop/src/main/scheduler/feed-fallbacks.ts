import type { PluginContributions } from '../../contracts/plugin-contributions.ts';
import type { PluginPackages } from '../plugins/packages.ts';

type Mapping = NonNullable<PluginContributions['feedFallbacks']>[number];
type JsonMapping = NonNullable<Mapping['json']>;

function matchTemplate(template: string, url: string) {
  const [prefix = '', suffix = ''] = template.split('{value}');
  if (!url.startsWith(prefix) || !url.endsWith(suffix)) return;
  const value = url.slice(prefix.length, url.length - suffix.length);
  if (/^[\w.-]{1,120}$/u.test(value)) return value;
}

function pathValue(value: unknown, path: readonly string[]) {
  for (const key of path) {
    if (!value || typeof value !== 'object' || !Object.hasOwn(value, key)) return;
    value = (value as Record<string, unknown>)[key];
  }
  return value;
}

function stringValue(value: unknown, path?: readonly string[]) {
  const entry = path ? pathValue(value, path) : undefined;
  return typeof entry === 'string' ? entry : undefined;
}

function parseMappedJson(value: unknown, mapping: JsonMapping) {
  const rows = pathValue(value, mapping.rows);
  if (!Array.isArray(rows)) throw new Error('The URL returned an unexpected feed format.');
  return rows.slice(0, 2000).flatMap((row) => {
    const title = stringValue(row, mapping.title);
    const link = stringValue(row, mapping.link);
    const identity = stringValue(row, mapping.id) || link;
    if (!identity || !title) return [];
    return [{ identity, title, link, description: stringValue(row, mapping.summary) }];
  });
}

export function bindFeedFallbacks(packages: PluginPackages) {
  const mappings = () => packages.list().flatMap(({ bundled, enabled, contributions }) =>
    bundled && enabled ? contributions?.feedFallbacks ?? [] : []);
  return {
    urls: (url: string) => mappings().flatMap(({ source, fallbacks }) => {
      const value = matchTemplate(source, url);
      return value ? fallbacks.map((fallback) => fallback.replace('{value}', value)) : [];
    }).slice(0, 3),
    json: (url: string, value: unknown) => {
      const mapping = mappings().find(({ json }) => json && matchTemplate(json.url, url))?.json;
      return mapping && parseMappedJson(value, mapping);
    },
  };
}
