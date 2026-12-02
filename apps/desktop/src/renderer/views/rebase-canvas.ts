import { checkViewDraft, type ViewDraft, type ViewNode } from '../../contracts/views.ts';

const equal = (left: unknown, right: unknown) => JSON.stringify(left) === JSON.stringify(right);

function merge<T>(base: T, local: T, remote: T): T {
  if (equal(local, base)) return remote;
  if (equal(remote, base) || equal(remote, local)) return local;
  throw new Error('Concurrent changes to the same page field.');
}

function appended(before: string[], after: string[]) {
  return before.every((item, index) => after[index] === item) ? after.slice(before.length) : undefined;
}

function children(base: string[] | undefined, local: string[] | undefined, remote: string[] | undefined) {
  if (local && remote) {
    const before = base ?? [];
    const addedHere = appended(before, local);
    const addedRemotely = appended(before, remote);
    if (addedHere && addedRemotely) return [...new Set([...before, ...addedHere, ...addedRemotely])];
  }
  return merge(base, local, remote);
}

function fields<T extends object>(base: T, local: T, remote: T): T {
  const keys = new Set([...Object.keys(base), ...Object.keys(local), ...Object.keys(remote)] as (keyof T)[]);
  return Object.fromEntries([...keys].map((key) => [key, merge(base[key], local[key], remote[key])])
    .filter(([, value]) => value !== undefined)) as T;
}

function mergeNode(base?: ViewNode, local?: ViewNode, remote?: ViewNode) {
  if (!base || !local || !remote) return merge(base, local, remote);
  const { children: before, props: beforeProps, ...rest } = base;
  const { children: edited, props: editedProps, ...editedRest } = local;
  const { children: incoming, props: incomingProps, ...incomingRest } = remote;
  return { ...fields(rest, editedRest, incomingRest), props: fields(beforeProps, editedProps, incomingProps),
    children: children(before, edited, incoming) };
}

function mergeNodes(base: ViewNode[], local: ViewNode[], remote: ViewNode[]) {
  const index = (nodes: ViewNode[]) => new Map(nodes.map((node) => [node.id, node]));
  const [before, edited, incoming] = [index(base), index(local), index(remote)];
  const ids = new Set([...incoming.keys(), ...edited.keys(), ...before.keys()]);
  return [...ids].flatMap((id) => {
    const node = mergeNode(before.get(id), edited.get(id), incoming.get(id));
    return node ? [node] : [];
  });
}

/** Rebase compatible saved changes over a local layout draft. An overlap keeps the existing conflict UI. */
export function rebaseCanvas(base: ViewDraft, local: ViewDraft, remote: ViewDraft) {
  try {
    const spec = {
      title: merge(base.spec.title, local.spec.title, remote.spec.title),
      root: merge(base.spec.root, local.spec.root, remote.spec.root),
      nodes: mergeNodes(base.spec.nodes, local.spec.nodes, remote.spec.nodes),
    };
    return checkViewDraft({ spec, params: fields(base.params, local.params, remote.params),
      bindings: merge(base.bindings, local.bindings, remote.bindings) });
  } catch { return undefined; }
}
