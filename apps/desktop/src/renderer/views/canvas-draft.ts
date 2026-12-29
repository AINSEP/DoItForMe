import { viewContainers, type ViewComponent } from '../../contracts/view-catalog.ts';
import type { ViewBinding, ViewDraft, ViewNode } from '../../contracts/views.ts';
import { blockTree, parentOf } from '@difm/views-design/react';
import { defaultProps } from './ViewEditor.tsx';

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
