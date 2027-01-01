import { materializeCustomView, rebaseCanvas } from '@jini-ai/canvas/views/core';
import { containerCatalog, slotBinding, viewDocument } from '../../core/views/custom-view.ts';
import { isDeepStrictEqual } from 'node:util';
import { bindingKey, type ViewBinding, type ViewDraft, type ViewNode } from '@difm/contracts';

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function mergeValue(base: unknown, local: unknown, next: unknown, path: string, conflicts: string[]): unknown {
  if (isDeepStrictEqual(local, base)) return next;
  if (isDeepStrictEqual(next, base) || isDeepStrictEqual(local, next)) return local;
  if (path.endsWith('.children')) {
    const children = mergeChildAdditions(base, local, next);
    if (children) return children;
  }
  if (isObject(base) && isObject(local) && isObject(next)) {
    const keys = new Set([...Object.keys(base), ...Object.keys(local), ...Object.keys(next)]);
    return Object.fromEntries([...keys].flatMap((key) => {
      const read = (object: Record<string, unknown>) => Object.hasOwn(object, key) ? object[key] : undefined;
      const value = mergeValue(read(base), read(local), read(next), `${path}.${key}`, conflicts);
      return value === undefined ? [] : [[key, value]];
    }));
  }
  conflicts.push(path);
  return local;
}

function mergeChildAdditions(base: unknown, local: unknown, next: unknown) {
  if (!Array.isArray(base) || !Array.isArray(local) || !Array.isArray(next)) return;
  const existing = new Set(base);
  const localOrder = local.filter((id) => existing.has(id));
  const nextOrder = next.filter((id) => existing.has(id));
  if (!isDeepStrictEqual(localOrder, base) || !isDeepStrictEqual(nextOrder, base)) return;
  const localIds = new Set(local);
  if (next.some((id) => !existing.has(id) && localIds.has(id))) return;
  const merged = [...local];
  next.forEach((id, index) => {
    if (!existing.has(id)) merged.splice(index === 0 ? 0 : merged.indexOf(next[index - 1]) + 1, 0, id);
  });
  return merged;
}

const keyed = <T,>(items: T[], key: (item: T) => string) => Object.fromEntries(items.map((item) => [key(item), item]));
const keyedDraft = ({ spec, bindings, params }: ViewDraft) => ({
  spec: { ...spec, nodes: keyed(spec.nodes, ({ id }) => id) },
  bindings: keyed(bindings, bindingKey), params,
});

export function mergeTemplateDraft(base: ViewDraft, local: ViewDraft, next: ViewDraft) {
  const conflicts = movedNodeConflicts(base, local, next);
  if (!conflicts.length && [base, local, next].every((draft) => sameLayout(base, draft))) {
    const rebased = rebaseCanvas({ base: viewDocument(base), local: viewDocument(local), remote: viewDocument(next), catalog: containerCatalog });
    if (rebased.ok) {
      const { title, nodes } = rebased.document;
      const draft = { ...local, spec: { root: local.spec.root, title, nodes: nodes as ViewNode[] } };
      return { draft, conflicts, structural: true };
    }
  }
  // Keep Edits needs a partial draft and every conflicting field. A canvas failure only names the first issue.
  const merged = mergeValue(keyedDraft(base), keyedDraft(local), keyedDraft(next), 'page', conflicts) as {
    spec: Omit<ViewDraft['spec'], 'nodes'> & { nodes: Record<string, ViewNode> };
    bindings: Record<string, ViewBinding>; params: ViewDraft['params'];
  };
  const draft = { ...merged, spec: { ...merged.spec, nodes: Object.values(merged.spec.nodes) }, bindings: Object.values(merged.bindings) };
  return { draft, conflicts, structural: false };
}

function parents({ spec }: ViewDraft) {
  return new Map(spec.nodes.flatMap(({ id, children = [] }) => children.map((child) => [child, id] as const)));
}

function movedNodeConflicts(base: ViewDraft, local: ViewDraft, next: ViewDraft) {
  const before = parents(base);
  const current = parents(local);
  const incoming = new Map(next.spec.nodes.map((node) => [node.id, node]));
  const present = new Set(local.spec.nodes.map(({ id }) => id));
  return base.spec.nodes.flatMap((node) => {
    if (!present.has(node.id) || before.get(node.id) === current.get(node.id)) return [];
    if (isDeepStrictEqual(node, incoming.get(node.id))) return [];
    return [`page.spec.nodes.${node.id} was moved locally and changed in the template`];
  });
}

// Template upgrades also support new roots, reordered or inserted children, and edits to approved sources and params.
// Those have their own conflict paths and ordering, which the structural revision API does not represent.
function sameLayout(base: ViewDraft, draft: ViewDraft) {
  // Bindings without saved defaults and literal objects shaped like paths are valid host data.
  const layout = ({ spec, bindings }: ViewDraft) => spec.nodes.map(({ id, children, component, props }) => ({
    id, children, component, targets: bindings.filter(({ node }) => node === id).map(({ slot }) => props[slot]),
  }));
  return base.spec.root === draft.spec.root && isDeepStrictEqual(layout(base), layout(draft))
    && isDeepStrictEqual(base.bindings, draft.bindings) && isDeepStrictEqual(base.params, draft.params)
    && materializeCustomView({ catalog: containerCatalog, rootId: draft.spec.root, value: viewDocument(draft), bindings: draft.bindings.map(slotBinding) }).ok;
}
