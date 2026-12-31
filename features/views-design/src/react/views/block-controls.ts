import { canvasParent, editCanvas, type CanvasDocument, type CanvasEdit } from '@jini-ai/canvas/views/core';
import { viewContainers, type ViewComponent, type ViewDraft, type ViewNode } from '@difm/contracts';
import { containerCatalog, viewDocument } from '../../core/views/custom-view.ts';
export { containerCatalog } from '../../core/views/custom-view.ts';
import type { Translate } from '../types.ts';

/** What lets Jini's move, remove and container controls work on a view draft. Both editors use it. */

const componentTitles: Partial<Record<ViewComponent, string>> = {
  Stack: 'Stacked layout', Stat: 'Statistic', Markdown: 'Text block', DataTable: 'Data table',
  SlideDeck: 'Slide deck', DateTime: 'Date and time', Diff: 'Text comparison', McpUi: 'MCP widget',
};

/** The words people see for a block type; the raw component name is for data and the assistant. */
export const componentTitle = (component: ViewComponent, t: Translate) => t(componentTitles[component] ?? component);

export function blockLabel({ spec }: ViewDraft, node: ViewNode, t: Translate) {
  if (node.label) return node.label;
  if (node.id === spec.root && viewContainers.has(node.component)) return t('Page layout');
  return componentTitle(node.component, t);
}

/** A view's spec is already Jini's node tree. */
export function pageDocument(draft: ViewDraft, label: (node: ViewNode) => string = (node) => node.label ?? node.id): CanvasDocument {
  return { ...viewDocument(draft), nodes: draft.spec.nodes.map((node) => ({ ...node, label: label(node) })) };
}

/** Jini decides from the component name whether a node takes children; `Column` is a list container it knows.
 *  Its parent control also offers a block's own children, so those read as leaves here. */
export function parentDocument(draft: ViewDraft, moving: string, label: (node: ViewNode) => string): CanvasDocument {
  const document = pageDocument(draft, label);
  const inside = blockTree(draft, moving);
  return { ...document, nodes: document.nodes.map((node, index) =>
    ({ ...node, component: !inside.has(node.id) && viewContainers.has(draft.spec.nodes[index]!.component) ? 'Column' : 'Leaf' })) };
}

const jiniWords: Partial<Record<string, string>> = { 'Move up': 'Move block up', 'Move down': 'Move block down',
  'Remove component': 'Remove block', 'Parent component': 'Container' };

/** Jini's words for its controls, in this app's. */
export const blockWords = (t: Translate) => (text: string) => t(jiniWords[text] ?? text);

export function parentOf(draft: ViewDraft, id: string) {
  return canvasParent({ document: viewDocument(draft), id }) as ViewNode | undefined;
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

export function appendComponent(draft: ViewDraft, component: ViewComponent, props: ViewDraft['params'], parentId?: string) {
  const { nodes, root } = draft.spec;
  const used = new Set(nodes.map(({ id }) => id));
  const unique = (prefix: string) => {
    let index = 1;
    while (used.has(`${prefix}-${index}`)) index++;
    return `${prefix}-${index}`;
  };
  const node = { id: unique(component), component, props };
  if (parentId) applyBlockEdit(draft, { kind: 'insert', parentId, node });
  else {
    draft.spec.root = unique('stack');
    nodes.push({ id: draft.spec.root, component: 'Stack', props: {}, children: [root, node.id] }, node);
  }
  return node.id;
}

/** Applies a move or a removal from Jini's controls to the draft, in place. The root stays. */
export function applyBlockEdit(draft: ViewDraft, edit: CanvasEdit) {
  if ((edit.kind === 'move' || edit.kind === 'remove') && !parentOf(draft, edit.id)) return;
  if (edit.kind === 'move') edit = moveBlock(draft, edit);
  // Display labels must never become saved node labels.
  const result = editCanvas({ document: viewDocument(draft), edit, catalog: containerCatalog });
  if (!result.ok) throw new Error(edit.kind === 'move' ? 'Choose a container outside this block.' : 'Could not change the layout.');
  // Edits only introduce host components. The editor can still contain unfinished fields until Save.
  draft.spec.nodes = result.document.nodes as ViewNode[];
  draft.spec.title = result.document.title;
  if (edit.kind === 'remove') {
    const kept = new Set(draft.spec.nodes.map(({ id }) => id));
    draft.bindings = draft.bindings.filter(({ node }) => kept.has(node));
  }
}

function moveBlock(draft: ViewDraft, edit: Extract<CanvasEdit, { kind: 'move' }>) {
  const target = draft.spec.nodes.find(({ id }) => id === edit.parentId);
  if (!target || !viewContainers.has(target.component)) throw new Error('Choose a container outside this block.');
  // The dialog can request the end of the list before knowing the destination's child count.
  return { ...edit, index: Math.min(edit.index, target.children?.length ?? 0) };
}
