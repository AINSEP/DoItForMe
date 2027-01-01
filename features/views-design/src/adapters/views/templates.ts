import { randomUUID } from 'node:crypto';
import { CommandRefusal } from '@difm/commands';
import type { PluginTemplateReview, ViewDraft } from '@difm/contracts';
type TemplateReview = PluginTemplateReview<ViewDraft>;
import { draftOf, type TemplateUpgrade, type ViewTarget } from '@difm/contracts';
import { type ContributionCatalog } from './contribution-catalog.ts';
import { activeWidget } from '../../core/views/active-widget.ts';
import type { ViewFailure, ViewRecords } from '../../core/ports.ts';
import { mapTemplateCollections } from '../../core/views/collection-references.ts';
import type { ViewStore } from './store.ts';
import { mergeTemplateDraft } from './template-merge.ts';

const expiry = 10 * 60_000;
type Candidate = Awaited<ReturnType<typeof readTemplate>>;
type Intent = { contribution: string; digest: string; version: string; until: number; owner?: string; enabled: boolean };

async function readTemplate(catalog: ContributionCatalog, store: ViewStore, id: string) {
  await catalog.ready;
  const entry = catalog.template(id);
  if (!entry) {
    throw new CommandRefusal('INPUT', catalog.page(id)
      ? 'The contribution is a plugin page, not an installable template. Use navigation.open with its page ID from template.search, or request a required grant with page.pluginAccess.'
      : 'Template not found. Pass the qualifiedId of a kind template result from template.search as contribution.');
  }
  const record = catalog.packageOf(entry.pluginId);
  const { content } = await catalog.resource(record, entry.viewSpec);
  const draft = store.validate(JSON.parse(content));
  mapTemplateCollections(draft, Object.fromEntries(entry.collections.map(({ id }) => [id, `@${id}`])));
  return { entry, record, draft };
}

function canEnable({ record }: Candidate) {
  return record.bundled === true && !record.mcpServers.length && !record.taskTypeIds?.length;
}

function templateBlockers(catalog: ContributionCatalog, candidate: Candidate) {
  const { entry, draft } = candidate;
  const blockers: string[] = [];
  if (!entry.compatible) blockers.push('This template needs a newer host API or a verified package.');
  if (!entry.enabled && !canEnable(candidate)) blockers.push('Enable the owning plugin in Add-ons before installing this template.');
  if (draft.bindings.some(({ source }) => source.kind === 'connector')) blockers.push('This template needs a reviewed connection mapping.');
  if (draft.spec.nodes.some(({ component }) => component === 'Image')) blockers.push('This template needs a workspace image mapping.');
  return [...blockers, ...missingRequirements(catalog, candidate)];
}

function missingRequirements(catalog: ContributionCatalog, { draft, entry }: Candidate) {
  const needs = new Map<string, string | undefined>();
  for (const node of draft.spec.nodes) {
    if (node.component === 'Widget') needs.set(String(node.props['widget']), String(node.props['version']));
  }
  const blockers: string[] = [];
  for (const requirement of entry.requires) {
    if (requirement.kind === 'widget') needs.set(requirement.id, requirement.version ?? needs.get(requirement.id));
    else blockers.push(`Review the required ${requirement.kind} ${requirement.id}.`);
  }
  for (const [id, version] of needs) {
    if (!availableWidget(catalog, entry.pluginId, id, version)) blockers.push(`Enable a compatible widget ${id}.`);
  }
  return blockers;
}

function availableWidget(catalog: ContributionCatalog, pluginId: string, id: string, version?: string) {
  const widget = version ? catalog.widget(id, version) : catalog.widgets({}).find(({ qualifiedId }) => id === qualifiedId);
  return widget && activeWidget({ ...widget, enabled: widget.enabled || widget.pluginId === pluginId });
}

function templateOrigin({ entry, record, draft }: Candidate, collections: Record<string, string> = {}) {
  const source = `template:${entry.qualifiedId}@${entry.version}` as const;
  return { source, template: { contribution: entry.qualifiedId, publisher: entry.publisher, version: entry.version,
    digest: record.digest!, base: draft, collections } };
}

function newer(next: string, installed: string) {
  return next.localeCompare(installed, 'en', { numeric: true }) > 0;
}

function checkUpgradeDigest(target: { apply: boolean; digest?: string }, digest: string | undefined) {
  if (target.apply && target.digest !== digest) throw new Error('The template package changed. Check for updates again.');
}

function upgradeCollections(records: ViewRecords, { entry }: Candidate, installed: Record<string, string>) {
  const conflicts: string[] = [];
  for (const schema of entry.collections) {
    const id = installed[schema.id];
    if (!id) conflicts.push(`Collection ${schema.title} is new. Review its schema by installing a new copy.`);
    else if (JSON.stringify(records.get(id)) !== JSON.stringify(schema)) {
      conflicts.push(`Collection ${schema.title} has a changed schema. Install a new copy to review it and keep the existing records.`);
    }
  }
  return conflicts;
}

function bindUpgrade(catalog: ContributionCatalog, store: ViewStore, records: ViewRecords, report?: ViewFailure) {
  return async (target: ViewTarget & { apply: boolean; keepEdits?: boolean; digest?: string }): Promise<TemplateUpgrade> => {
    const { view } = store.current(target);
    const old = view.template;
    if (!old) throw new Error('This page has no template provenance.');
    const candidate = await readTemplate(catalog, store, old.contribution);
    const { entry } = candidate;
    const { version } = entry;
    if (!newer(version, old.version)) return { version, conflicts: [] };
    const digest = candidate.record.digest;
    checkUpgradeDigest(target, digest);
    const blockers = [...templateBlockers(catalog, candidate), ...upgradeCollections(records, candidate, old.collections)];
    if (blockers.length) return { version, digest, conflicts: blockers };
    const draft = mapTemplateCollections(candidate.draft, old.collections);
    const preview = mergeTemplateDraft(old.base, draftOf(view), draft);
    const merged = { draft: preview.draft, conflicts: preview.conflicts };
    try { store.validate(merged.draft); }
    catch (error) {
      report?.({ operation: 'views.template.merge', error });
      return { version, digest, conflicts: [...merged.conflicts, 'The merged layout needs manual repair.'] };
    }
    if (!target.apply || (merged.conflicts.length && !target.keepEdits)) return { version, digest, ...merged };
    if (!catalog.packageOf(entry.pluginId).enabled) throw new Error('Enable the template plugin before applying the update.');
    const origin = templateOrigin({ ...candidate, draft }, old.collections);
    const applied = await store.applyTemplate(target, preview, origin, () => {
      const latest = catalog.packageOf(entry.pluginId);
      return latest.enabled ? latest.digest : undefined;
    });
    return { version, digest, ...merged, applied };
  };
}

function installCandidate(store: ViewStore, records: ViewRecords, candidate: Candidate, intent: string) {
  return records.transaction(() => {
    const existing = store.byIntent(intent);
    if (existing) return existing;
    const collections = Object.fromEntries(candidate.entry.collections.map((schema) => [schema.id, records.create(schema)]));
    const draft = mapTemplateCollections(candidate.draft, collections);
    return store.create({ draft, origin: templateOrigin({ ...candidate, draft }, collections), pinned: true, saved: true, intent });
  });
}

export function bindTemplates(catalog: ContributionCatalog, store: ViewStore, records: ViewRecords, report?: ViewFailure) {
  const intents = new Map<string, Intent>();
  const review = async (id: string, owner?: string): Promise<TemplateReview> => {
    const candidate = await readTemplate(catalog, store, id);
    for (const [token, { until }] of intents) if (until <= Date.now()) intents.delete(token);
    if (intents.size >= 128) intents.delete(intents.keys().next().value!);
    const token = randomUUID();
    const { entry, record, draft } = candidate;
    intents.set(token, { contribution: id, digest: record.digest!, version: entry.version, until: Date.now() + expiry, owner, enabled: entry.enabled });
    return { token, entry, preview: draft, blockers: templateBlockers(catalog, candidate), components: [...new Set(draft.spec.nodes.map((node) =>
      node.component === 'Widget' ? String(node.props['widget']) : node.component))] };
  };
  const readReviewed = async (token: string, owner?: string) => {
    const intent = intents.get(token);
    if (!intent || intent.owner !== owner || intent.until <= Date.now()) {
      throw new CommandRefusal('INPUT', 'Reopen the template review before installing.');
    }
    const candidate = await readTemplate(catalog, store, intent.contribution);
    checkIntent(catalog, candidate, intent);
    if (owner && candidate.entry.enabled !== intent.enabled) throw new CommandRefusal('CHANGED', 'The template plugin changed. Reopen its review.');
    return { candidate, intent };
  };
  const apply = async (token: string, owner?: string) => {
    const existing = store.byIntent(token);
    if (existing) return existing;
    let { candidate, intent } = await readReviewed(token, owner);
    const { entry } = candidate;
    if (!entry.enabled && canEnable(candidate)) {
      // Check all other requirements before enabling the reviewed UI-only package.
      await catalog.enable(entry.pluginId);
      candidate = await readTemplate(catalog, store, intent.contribution);
    }
    checkIntent(catalog, candidate, intent);
    const page = installCandidate(store, records, candidate, token);
    intents.delete(token);
    return page;
  };
  return { review, reviewed: async (token: string, owner: string) => {
    const { candidate: { entry }, intent } = await readReviewed(token, owner);
    return { entry, digest: intent.digest };
  }, install: singleInstall(apply), upgrade: bindUpgrade(catalog, store, records, report) };
}

function checkIntent(catalog: ContributionCatalog, candidate: Candidate, intent: Intent) {
  if (candidate.record.digest !== intent.digest || candidate.entry.version !== intent.version) throw new Error('The template changed. Reopen its review.');
  const blockers = templateBlockers(catalog, candidate);
  if (blockers.length) throw new Error(blockers.join(' '));
}

export type TemplateService = ReturnType<typeof bindTemplates>;

function singleInstall(apply: (token: string, owner?: string) => Promise<ReturnType<ViewStore['create']>>) {
  const pending = new Map<string, ReturnType<typeof apply>>();
  return (token: string, owner?: string) => {
    const key = JSON.stringify([token, owner]);
    const existing = pending.get(key);
    if (existing) return existing;
    const result = apply(token, owner).finally(() => { pending.delete(key); });
    pending.set(key, result);
    return result;
  };
}
