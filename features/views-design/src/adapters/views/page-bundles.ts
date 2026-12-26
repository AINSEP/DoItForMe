import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { redactSecrets } from '@jini-ai/core';
import { z } from 'zod';
import { pageBundle, type ImportChoices, type ImportReview, type PageBundle, type PageDependency } from '@difm/contracts';
import { viewCatalog } from '@difm/contracts';
import { checkViewDraft, draftOf, type ViewBinding, type ViewDraft, type ViewTarget } from '@difm/contracts';
import type { ViewRecords } from '../../core/ports.ts';
import { mapCollections } from '../../core/views/collection-references.ts';
import { type ContributionCatalog } from './contribution-catalog.ts';
import { activeWidget } from '../../core/views/active-widget.ts';
import type { ViewStore } from './store.ts';

const imageRef = viewCatalog.Image.shape.reference;
type Connector = Extract<ViewBinding['source'], { kind: 'connector' }>;
type Ports = { store: ViewStore; records: ViewRecords; catalog: ContributionCatalog;
  image: (reference: string) => boolean; connector: (source: Connector) => boolean };

function widgetDependency(catalog: ContributionCatalog, node: ViewDraft['spec']['nodes'][number]): PageDependency {
  const { widget, version } = viewCatalog.Widget.parse(node.props);
  const installed = catalog.widget(widget, version);
  return {
    key: `widget:${widget}@${version}`, label: `Widget ${widget} ${version}`, needsMapping: false,
    issue: installed && activeWidget(installed) ? undefined : 'Enable a compatible widget before using this component.',
  };
}

function imageDependencies(draft: ViewDraft, node: ViewDraft['spec']['nodes'][number]): PageDependency[] {
  const binding = draft.bindings.find((binding) => binding.node === node.id && binding.slot === 'reference');
  if (binding && binding.source.kind !== 'literal') throw new Error('Use a specific Library image before sharing this page.');
  const refs = [binding?.source.kind === 'literal' ? binding.source.value : undefined, node.props['reference']].filter((ref) => ref !== undefined);
  return refs.map((ref) => {
    const key = imageRef.parse(ref);
    return { key, label: `Library image ${key}`, needsMapping: true };
  });
}

function collectDependencies(ports: Ports, draft: ViewDraft) {
  const nodes = draft.spec.nodes.flatMap((node) => {
    if (node.component === 'Widget') return [widgetDependency(ports.catalog, node)];
    return node.component === 'Image' ? imageDependencies(draft, node) : [];
  });
  const connections = draft.bindings.flatMap(({ source }) => {
    if (source.kind !== 'connector') return [];
    const external = source.target === 'external';
    const issue = !external && !ports.connector(source) ? 'Enable the required read-only plugin tool before use.' : undefined;
    return [{ key: connectionKey(source), label: `${external ? 'Connection' : 'Plugin'} · ${source.id} · ${source.tool}`, needsMapping: external, issue }];
  });
  return [...new Map([...nodes, ...connections].map((dependency) => [dependency.key, dependency])).values()];
}

const connectionKey = ({ target, id, tool }: Connector) => `${target}/${id}/${tool}`;

function remapImages(ports: Ports, draft: ViewDraft, references: ImportChoices['references']) {
  const image = (previous: unknown) => {
    const value = references[imageRef.parse(previous)] ?? '';
    const next = value.startsWith('LIB:') ? value : `LIB:${value}`;
    if (!imageRef.safeParse(next).success || !ports.image(next)) throw new Error('Choose a shared workspace Library image.');
    return next;
  };
  for (const node of draft.spec.nodes) {
    if (node.component === 'Image' && node.props['reference'] !== undefined) node.props['reference'] = image(node.props['reference']);
  }
  const nodes = new Map(draft.spec.nodes.map(({ id, component }) => [id, component]));
  for (const binding of draft.bindings) {
    const { source } = binding;
    if (source.kind === 'literal' && binding.slot === 'reference' && nodes.get(binding.node) === 'Image') source.value = image(source.value);
  }
}

function remapDependencies(ports: Ports, draft: ViewDraft, references: ImportChoices['references']) {
  remapImages(ports, draft, references);
  for (const { source } of draft.bindings) {
    if (source.kind === 'connector' && source.target === 'external') {
      source.id = references[connectionKey(source)] ?? '';
      if (!ports.connector(source)) throw new Error(`Choose a connection that grants read access to ${source.tool}.`);
    }
  }
  return draft;
}

const sensitiveKey = /^(?:authorization|credentials?|password|secret|api[-_]?key|(?:access|refresh|auth)[-_]?token)$/iu;

function cleanBundle(draft: ViewDraft) {
  const copy = structuredClone(draft);
  for (const node of copy.spec.nodes) {
    if (node.component === 'Collection') delete node.props['data'];
  }
  const collections = new Set(copy.spec.nodes.filter(({ component }) => component === 'Collection').map(({ id }) => id));
  copy.bindings = copy.bindings.filter(({ node, slot, source }) =>
    source.kind !== 'literal' || slot !== 'data' || !collections.has(node));
  return JSON.parse(JSON.stringify(copy, (key, value: unknown) => {
    if (sensitiveKey.test(key)) return undefined;
    return typeof value === 'string' ? redactSecrets({ input: value }) : value;
  })) as ViewDraft;
}

function exportPage(ports: Ports, target: ViewTarget): PageBundle {
  const draft = cleanBundle(draftOf(ports.store.current(target).view));
  collectDependencies(ports, draft);
  const ids = new Map<string, string>();
  const collections: PageBundle['collections'] = {};
  const portable = mapCollections(draft, (ref) => {
    const alias = ids.get(ref) ?? `collection-${ids.size + 1}`;
    if (!ids.has(ref)) { ids.set(ref, alias); collections[alias] = ports.records.get(ref); }
    return `@${alias}`;
  });
  return { format: 'difm-page', version: 1, draft: checkViewDraft(portable), collections };
}

function reviewBundle(ports: Ports, source: string) {
  const bundle = pageBundle.parse(JSON.parse(source));
  const draft = checkViewDraft(cleanBundle(checkViewDraft(bundle.draft)));
  const used = new Set<string>();
  mapCollections(draft, (ref) => {
    if (!ref.startsWith('@') || !Object.hasOwn(bundle.collections, ref.slice(1))) throw new Error('The bundle contains an undeclared collection.');
    used.add(ref.slice(1));
    return ref;
  });
  const local = ports.records.list();
  const collections = [...used].map((key) => {
    const schema = bundle.collections[key]!;
    const compatible = local.filter(({ schema: candidate }) => isDeepStrictEqual(candidate.fields, schema.fields) && candidate.statusField === schema.statusField)
      .map(({ id, schema }) => ({ id, title: schema.title }));
    return { key, schema, compatible };
  });
  return { draft, collections, dependencies: collectDependencies(ports, draft) };
}

function chooseCollection(records: ViewRecords, { key, schema }: ReturnType<typeof reviewBundle>['collections'][number], choices: ImportChoices) {
  const choice = choices.collections[key];
  if (choice === 'new') return records.create(schema);
  const id = z.uuid().safeParse(choice);
  if (id.success) {
    const current = records.get(id.data);
    if (isDeepStrictEqual(current.fields, schema.fields) && current.statusField === schema.statusField) return id.data;
  }
  throw new Error(`Choose a compatible collection for ${schema.title}.`);
}

export function bindPageBundles(ports: Ports) {
  const pending = new Map<string, { review: ReturnType<typeof reviewBundle>; until: number; scope?: string }>();
  return {
    export: (target: ViewTarget) => exportPage(ports, target),
    review: (source: string, scope?: string): ImportReview => {
      const review = reviewBundle(ports, source);
      for (const [token, intent] of pending) if (intent.until <= Date.now()) pending.delete(token);
      if (pending.size >= 32) pending.delete(pending.keys().next().value!);
      const token = randomUUID();
      pending.set(token, { review, scope, until: Date.now() + 10 * 60_000 });
      return { token, title: review.draft.spec.title, components: [...new Set(review.draft.spec.nodes.map(({ component }) => component))],
        collections: review.collections, dependencies: review.dependencies };
    },
    apply: (token: string, choices: ImportChoices, scope?: string) => ports.records.transaction(() => {
      const intent = pending.get(token);
      if (scope !== undefined && (!intent || intent.scope !== scope)) throw new Error('Review the page bundle in this chat before importing.');
      const previous = ports.store.byIntent(token);
      if (previous) return previous;
      if (!intent || intent.until <= Date.now()) throw new Error('Review the page bundle again before importing.');
      const { review } = intent;
      const ids = new Map(review.collections.map((collection) => [collection.key, chooseCollection(ports.records, collection, choices)]));
      const available = remapDependencies(ports, mapCollections(review.draft, (ref) => ids.get(ref.slice(1))!), choices.references);
      return ports.store.create({ draft: available, saved: true, intent: token });
    }),
  };
}
