import { createDesktopSearchStore } from './search-store.ts';
import type { ToolDescriptor } from '@jini-ai/core';
import {
  buildToolCatalogQuery, createRefreshingToolCatalogQuery,
  type SourceClassifier,
} from '@jini-ai/registry/tool-catalog-builder';
import { createSearchEnricher } from '@jini-ai/core/tool-catalog-memory';
import { createSystemClock } from '@jini-ai/platform/system';

const searchStore = createDesktopSearchStore();
const classifier: SourceClassifier = { classify: ({ id }) => {
  const dot = id.indexOf('.');
  return dot > 0 ? id.slice(0, dot) : 'desktop';
} };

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

export function rankingVocabulary(keywords: Record<string, string>) {
  const indexed = { ...keywords };
  for (const [phrase, id] of Object.entries(commandIntents)) indexed[id] = [indexed[id], intentToken(phrase)].filter(Boolean).join(' ');
  return indexed;
}

function expandIntent(query: string) {
  const phrase = query.toLocaleLowerCase('en').match(/[a-z]+/gu)?.join(' ') ?? '';
  return Object.hasOwn(commandIntents, phrase) ? query + ' ' + intentToken(phrase) : query;
}

/** Optional ranker only. The Jini surface owns discovery, admission and descriptors. */
export function rankDesktopCommands(source: () => readonly ToolDescriptor[], keywords: () => Record<string, string>, revision?: () => string) {
  const registry = { list: source, revision };
  const query = createRefreshingToolCatalogQuery({ registry, seed: () => {
    const descriptors = source();
    return { ids: descriptors.map(({ id }) => id), query: buildToolCatalogQuery({
      source: { list: () => descriptors }, storeFactory: searchStore, clock: createSystemClock(), classifier,
      enricher: createSearchEnricher({ marker: '\n[search vocabulary]\n', keywords: rankingVocabulary(keywords()), questions: {} }),
    }) };
  } });
  return {
    search: ({ query: text }: { query: string }, options?: { limit?: number }) => query.search({ query: expandIntent(text) }, options),
    describe: query.describe,
    ids: () => query.current().ids,
  };
}
