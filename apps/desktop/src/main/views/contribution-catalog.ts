import { createHash } from 'node:crypto';
import type { CatalogMatch, PluginPageDefinition, PluginPageEntry, WidgetEntry } from '../../contracts/plugin-ui.ts';
import type { PluginPackages } from '../plugins/packages.ts';
import type { PluginRecord } from '../plugins/registry.ts';

type PageReview = {
  allows: (page: Pick<PluginPageEntry, 'qualifiedId' | 'digest' | 'requiresPermissions'>) => boolean;
  commands: (commands: PluginPageEntry['commands']) => boolean;
};
const supportedHostApi = 1;
type Definition = { id: string; minHostApi: number };

function identify(plugin: PluginRecord, definition: Definition) {
  return {
    qualifiedId: `${plugin.id}/${definition.id}`, pluginId: plugin.id,
    publisher: plugin.bundled ? 'Do It For Me' : plugin.id, packageVersion: plugin.version, enabled: plugin.enabled,
    compatible: definition.minHostApi <= supportedHostApi && Boolean(plugin.digest),
  };
}

function widgetEntries(plugin: PluginRecord): WidgetEntry[] {
  return (plugin.contributions?.ui?.widgets ?? []).map((widget) => ({
    ...widget, ...identify(plugin, widget),
    trust: plugin.bundled && widget.runtime.kind === 'sandbox' ? 'sandbox' : 'unadmitted',
  }));
}

function verifiedPageArtifact(plugin: PluginRecord, { rendererKey, artifact, artifactDigest }: PluginPageDefinition) {
  return Boolean(artifact && artifactDigest && plugin.reviewedPages?.[rendererKey] === artifactDigest &&
    plugin.uiFiles?.[artifact] === artifactDigest);
}

function trustedPage(plugin: PluginRecord, page: PluginPageDefinition, review?: PageReview): PluginPageEntry['trust'] {
  if (!plugin.bundled) return 'unadmitted';
  if (page.stub) return 'stub';
  return verifiedPageArtifact(plugin, page) && review?.commands(page.commands) ? 'reviewed-sandbox' : 'unadmitted';
}

function pageEntries(plugin: PluginRecord, review?: PageReview): PluginPageEntry[] {
  return (plugin.contributions?.ui?.pages ?? []).map((page) => {
    const entry = { ...page, ...identify(plugin, page), digest: plugin.digest };
    return { ...entry, trust: trustedPage(plugin, page, review), granted: review?.allows(entry) ?? false };
  });
}

function eligiblePage({ enabled, compatible, trust, requires, requiresPermissions, commands, granted }: PluginPageEntry) {
  if (!enabled || !compatible || requires.length) return false;
  if (trust === 'reviewed-sandbox') return granted;
  return trust === 'stub' && !requiresPermissions.length && !commands.length;
}

function matches<T extends { qualifiedId: string; title: string; description: string; tags: string[]; compatible: boolean; enabled: boolean }>(
  entries: T[], { query = '' }: { query?: string },
) {
  const words = query.toLowerCase().trim().split(/\s+/u).filter(Boolean);
  return entries.map((entry) => {
    const search = [entry.qualifiedId, entry.title, entry.description, ...entry.tags].join(' ').toLowerCase();
    return { entry, score: words.filter((word) => search.includes(word)).length };
  }).filter(({ score }) => !words.length || score > 0)
    .sort((a, b) => Number(b.entry.compatible) - Number(a.entry.compatible) ||
      Number(b.entry.enabled) - Number(a.entry.enabled) || b.score - a.score || a.entry.title.localeCompare(b.entry.title))
    .slice(0, 60).map(({ entry }) => entry);
}

export function activeWidget(entry: WidgetEntry) {
  return entry.compatible && entry.enabled && entry.trust === 'sandbox' && !entry.requires.length && !entry.capabilities.length;
}

export function bindContributionCatalog(packages: PluginPackages, review?: PageReview) {
  const plugins = () => packages.list().filter(({ contributions }) => contributions?.ui).map(({ id }) => packages.get({ id }));
  const widgets = () => plugins().flatMap(widgetEntries);
  const pages = () => plugins().flatMap((plugin) => pageEntries(plugin, review));
  const templates = () => plugins().flatMap((plugin) => (plugin.contributions?.ui?.templates ?? [])
    .map((template) => ({ ...template, ...identify(plugin, template), kind: 'template' as const, trust: 'declarative' as const })));
  const packageOf = (pluginId: string) => packages.get({ id: pluginId });
  return {
    ready: packages.ready, packageOf,
    keywords: (id: string) => packages.list().filter(({ bundled }) => bundled)
      .map(({ contributions }) => contributions?.toolKeywords?.[id]).flat().filter(Boolean).join(' '),
    widgets: (input: { query?: string }) => matches(widgets(), input),
    widget: (id: string, version: string) => {
      const plugin = packages.find({ id: id.split('/')[0]! });
      return plugin && widgetEntries(plugin).find(({ qualifiedId, version: candidate }) => id === qualifiedId && version === candidate);
    },
    template: (id: string) => templates().find(({ qualifiedId }) => id === qualifiedId),
    search: (input: { query?: string }): CatalogMatch[] => matches<CatalogMatch>([
      ...templates(), ...pages().map((page) => ({ ...page, kind: 'page' as const })),
    ], input),
    page: (id: string) => pages().find(({ qualifiedId }) => id === qualifiedId),
    panels: () => pages().filter(eligiblePage),
    enable: (id: string) => packages.toggle({ id, enabled: true }),
    resource: async (record: PluginRecord, file: string) => {
      const content = await packages.file({ id: record.id, file });
      const digest = createHash('sha256').update(content).digest('hex');
      if (record.uiFiles?.[file] !== digest || packageOf(record.id).digest !== record.digest) {
        throw new Error('The UI contribution changed. Reopen its preview.');
      }
      return { content, digest };
    },
  };
}
export type ContributionCatalog = ReturnType<typeof bindContributionCatalog>;
