import { createDesktopSearchStore } from './search-store.ts';
import type { commandCatalogEntries } from './mcp.ts';
import { createToolRegistrationScope, createToolRegistry, type ToolDescriptor, type ToolMetadata } from '@jini-ai/core';
import {
  buildToolCatalogQuery, createMemoryCatalogStoreFactory, createRefreshingToolCatalogQuery, createSearchEnricher,
  type SourceClassifier,
} from '@jini-ai/registry/tool-catalog-builder';
import { createSystemClock } from '@jini-ai/platform/system';

const searchStore = createDesktopSearchStore();
const classifier: SourceClassifier = { classify: ({ id }) => {
  const dot = id.indexOf('.');
  return dot > 0 ? id.slice(0, dot) : 'desktop';
} };

export function desktopCatalog({ list, keywords = {}, revision }: {
  list: () => readonly ToolDescriptor[]; keywords?: Record<string, string> | (() => Record<string, string>); revision?: () => number | undefined;
}) {
  const registry = createToolRegistry({});
  const live = createToolRegistrationScope({ registry });
  const storeFactory = createMemoryCatalogStoreFactory({});
  const clock = createSystemClock();
  let vocabulary: Record<string, string> = {};
  let fingerprint: string | undefined;
  let previousRevision: number | undefined;
  const refresh = () => {
    const currentRevision = revision?.();
    if (currentRevision !== undefined && currentRevision === previousRevision) return;
    const descriptors = list();
    const words = typeof keywords === 'function' ? keywords() : keywords;
    const current = JSON.stringify([descriptors, words]);
    if (fingerprint !== current) {
      live.replace({ registrations: descriptors.map((descriptor) => ({
        descriptor, policy: { authorize: () => 'deny' }, handler: async () => { throw new Error('Discovery metadata only.'); },
      })) });
      vocabulary = words;
      fingerprint = current;
    }
    previousRevision = currentRevision;
  };
  refresh();
  const query = createRefreshingToolCatalogQuery({ registry, seed: () => ({
    query: buildToolCatalogQuery({ source: { list: () => registry.list({}) }, storeFactory, clock, classifier,
      enricher: createSearchEnricher({ marker: ' [[DIFM search]]', keywords: vocabulary, questions: {} }) }),
  }) });
  return {
    describe: (input: Parameters<typeof query.describe>[0]) => { refresh(); return query.describe(input); },
    search: (...args: Parameters<typeof query.search>) => { refresh(); return query.search(...args); },
  };
}

// FTS5 matches words independently. Add an indexed phrase synonym so a plain
// two-word intent isn't outranked by several occurrences of just its noun.
const commandIntents = {
  'open memory': 'navigation.open',
  'open task': 'task.open',
  'open file': 'files.open',
  'open pdf': 'pdf.open',
  'search memory': 'memory.search',
} as const;

const intentToken = (phrase: string) => 'difmintent' + phrase.replaceAll(' ', '');

function indexIntents(keywords: Record<string, string>) {
  const indexed = { ...keywords };
  for (const [phrase, id] of Object.entries(commandIntents)) indexed[id] = [indexed[id], intentToken(phrase)].filter(Boolean).join(' ');
  return indexed;
}

function expandIntent(query: string) {
  const phrase = query.toLocaleLowerCase('en').match(/[a-z]+/gu)?.join(' ') ?? '';
  return Object.hasOwn(commandIntents, phrase) ? query + ' ' + intentToken(phrase) : query;
}

/** Catalog guidance entries are schema-bearing but are not Jini registry execution targets. */
export function scopedDesktopCatalog({ tools, commands, keywords }: {
  tools: readonly ToolDescriptor[];
  commands: ReturnType<typeof commandCatalogEntries>;
  keywords: Record<string, string>;
}) {
  const registered = new Set(tools.map(({ id }) => id));
  const commandById = new Map(commands.filter(({ id }) => !registered.has(id)).map((info) => [info.id, info]));
  const query = buildToolCatalogQuery({
    source: { list: () => [...tools, ...[...commandById.values()].filter(({ uiOnly }) => !uiOnly)] },
    storeFactory: searchStore, clock: createSystemClock(), classifier,
    enricher: createSearchEnricher({ marker: ' [[DIFM search]]', keywords: indexIntents(keywords), questions: {} }),
  });
  return {
    search: ({ query: text }: { query: string }, options?: { limit?: number }) => query.search({ query: expandIntent(text) }, options),
    describe: ({ id }: { id: string }) => {
      const info = commandById.get(id);
      if (!info) return query.describe({ id });
      return { source: 'desktop', ...info, targetToolIds: ['run_command'], metadata: { mcpGatewayOnly: true } as ToolMetadata,
        ...(info.uiOnly ? {} : { call: `Use run_command with {"command":${JSON.stringify(id)},"input":{...}}.` }) };
    },
  };
}
