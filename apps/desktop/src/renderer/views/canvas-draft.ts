import { viewContainers, type ViewComponent } from '../../contracts/view-catalog.ts';
import type { ViewBinding, ViewDraft, ViewNode } from '../../contracts/views.ts';
import { defaultProps } from './ViewEditor.tsx';

export function parentOf({ spec }: ViewDraft, id: string) {
  return spec.nodes.find((node) => node.children?.includes(id));
}

function nextId(nodes: ViewNode[], prefix: string) {
  const ids = new Set(nodes.map(({ id }) => id));
  let index = 1;
  while (ids.has(`${prefix}-${index}`)) index++;
  return `${prefix}-${index}`;
}

export function addBlock(draft: ViewDraft, component: ViewComponent, selected: string) {
  const { spec } = draft;
  const node = { id: nextId(spec.nodes, component), component, props: defaultProps(component) };
  const current = spec.nodes.find(({ id }) => id === selected);
  const container = current && viewContainers.has(current.component) ? current : parentOf(draft, selected);
  if (container) container.children = [...container.children ?? [], node.id];
  else {
    const id = nextId(spec.nodes, 'stack');
    spec.nodes.push({ id, component: 'Stack', props: {}, children: [spec.root, node.id] });
    spec.root = id;
  }
  spec.nodes.push(node);
  return node.id;
}

export function moveBlock(draft: ViewDraft, id: string, offset: number) {
  const children = parentOf(draft, id)?.children;
  if (!children) return;
  const index = children.indexOf(id);
  const destination = index + offset;
  if (destination < 0 || destination >= children.length) return;
  children.splice(index, 1);
  children.splice(destination, 0, id);
}

export function blockTree(draft: ViewDraft, root: string) {
  const nodes = new Map(draft.spec.nodes.map((node) => [node.id, node]));
  const ids = new Set<string>();
  const traverse = (id: string) => {
    if (ids.has(id)) return;
    ids.add(id);
    nodes.get(id)?.children?.forEach(traverse);
  };
  traverse(root);
  return ids;
}

export function removeBlock(draft: ViewDraft, node: ViewNode) {
  const parent = parentOf(draft, node.id);
  if (!parent) return draft.spec.root;
  const removed = blockTree(draft, node.id);
  parent.children = parent.children?.filter((id) => id !== node.id);
  draft.spec.nodes = draft.spec.nodes.filter(({ id }) => !removed.has(id));
  draft.bindings = draft.bindings.filter(({ node }) => !removed.has(node));
  return parent.id;
}

export function changeBlock(draft: ViewDraft, next: ViewNode, bindings: ViewBinding[], parent: string) {
  const previous = parentOf(draft, next.id);
  const target = draft.spec.nodes.find(({ id }) => id === parent);
  if (previous && target && previous.id !== target.id) {
    if (!viewContainers.has(target.component) || blockTree(draft, next.id).has(parent)) throw new Error('Choose a container outside this block.');
    previous.children = previous.children?.filter((id) => id !== next.id);
    target.children = [...target.children ?? [], next.id];
  }
  draft.spec.nodes = draft.spec.nodes.map((node) => node.id === next.id ? next : node);
  draft.bindings = [...draft.bindings.filter(({ node }) => node !== next.id), ...bindings];
}
