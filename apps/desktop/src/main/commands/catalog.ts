import { createToolRegistrationScope, createToolRegistry, type ToolDescriptor } from '@jini-ai/core';
import {
  buildToolCatalogQuery, createMemoryCatalogStoreFactory, createRefreshingToolCatalogQuery, createSearchEnricher,
  type SourceClassifier,
} from '@jini-ai/registry/tool-catalog-builder';
import { createSystemClock } from '@jini-ai/platform/system';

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
