import { descriptionTail } from './description-tail.ts';
import { createDesktopSearchStore } from './search-store.ts';
import type { ToolDescriptor } from '@jini-ai/core';
import {
  buildToolCatalogQuery, createRefreshingToolCatalogQuery,
  type SourceClassifier,
} from '@jini-ai/registry/tool-catalog-builder';
import { createSearchEnricher } from '@jini-ai/core/tool-catalog-memory';
import { createSystemClock } from '@jini-ai/platform/system';
import { toolSearchDescriptionLead } from '@jini-ai/core/tool-search-ranker';

const searchStore = createDesktopSearchStore();
const classifier: SourceClassifier = { classify: ({ id }) => {
  const dot = id.indexOf('.');
  return dot > 0 ? id.slice(0, dot) : 'desktop';
} };

// FTS5 matches words independently. Add an indexed phrase synonym so a plain
// two-word intent isn't outranked by several occurrences of just its noun.
const commandIntents = {
  'open memory': 'navigation.open',
  'import tasks': 'task.importTodos',
  'import todos': 'task.importTodos',
  'open task': 'task.open',
  'needs you': 'task.open',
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

/** Jini indexes only the opening of a sectioned description, so the closing "Keywords:" words go in their own field. */
function withSearchWords(descriptor: ToolDescriptor): ToolDescriptor {
  const description = descriptor.description ?? '';
  const { words, phrases } = descriptionTail(description);
  const sectioned = toolSearchDescriptionLead({ description }) !== description;
  const keywords = sectioned && words ? [descriptor.keywords, words].filter(Boolean).join(' ') : descriptor.keywords;
  // The closing example requests are indexed as search queries.
  // search.keywords is left alone: setting it would replace the app's keyword list for this tool.
  const { search } = descriptor.metadata ?? {};
  const queries = [...new Set([...(search?.queries ?? []), ...phrases])];
  return {
    ...descriptor,
    ...(keywords && { keywords }),
    ...(queries.length && { metadata: { ...descriptor.metadata, search: { ...search, queries } } }),
  };
}

/** Optional ranker only. The Jini surface owns discovery, admission and descriptors. */
export function rankDesktopCommands(source: () => readonly ToolDescriptor[], keywords: () => Record<string, string>, revision?: () => string) {
  const seed = () => {
    const descriptors = source().map(withSearchWords);
    return { ids: descriptors.map(({ id }) => id), query: buildToolCatalogQuery({
      source: { list: () => descriptors }, storeFactory: searchStore, clock: createSystemClock(), classifier,
      enricher: createSearchEnricher({ marker: '\n[search vocabulary]\n', keywords: rankingVocabulary(keywords()), questions: {} }),
    }) };
  };
  // The host revision covers the command registry, installed plugin tools and search vocabulary.
  const catalog = createRefreshingToolCatalogQuery({ seed, getRevision: () => revision?.() });
  return {
    search: ({ query: text }: { query: string }, options?: { limit?: number }) => catalog.search({ query: expandIntent(text) }, options),
    describe: catalog.describe,
    ids: () => catalog.current().ids,
  };
}
