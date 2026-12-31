import { appendComponent, applyBlockEdit, parentOf } from '@difm/views-design/react';
import { viewContainers, type ViewComponent } from '../../contracts/view-catalog.ts';
import type { ViewBinding, ViewDraft, ViewNode } from '../../contracts/views.ts';
import { defaultProps } from './ViewEditor.tsx';

export function addBlock(draft: ViewDraft, component: ViewComponent, selected: string) {
  const current = draft.spec.nodes.find(({ id }) => id === selected);
  const container = current && viewContainers.has(current.component) ? current : parentOf(draft, selected);
  return appendComponent(draft, component, defaultProps(component), container?.id);
}

export function changeBlock(draft: ViewDraft, next: ViewNode, bindings: ViewBinding[], parent: string) {
  const previous = parentOf(draft, next.id);
  const target = draft.spec.nodes.find(({ id }) => id === parent);
  if (previous && target && previous.id !== target.id) {
    applyBlockEdit(draft, { kind: 'move', id: next.id, parentId: parent, index: target.children?.length ?? 0 });
  }
  applyBlockEdit(draft, { kind: 'configure', id: next.id, label: next.label, props: next.props });
  draft.bindings = [...draft.bindings.filter(({ node }) => node !== next.id), ...bindings];
}
