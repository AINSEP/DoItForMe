import type { CanvasCatalog, CanvasDocument, CanvasEdit } from '@jini-ai/canvas/views/core';
import { viewContainers, type ViewComponent, type ViewDraft, type ViewNode } from '@difm/contracts';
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
export function pageDocument({ spec }: ViewDraft, label: (node: ViewNode) => string = (node) => node.label ?? node.id): CanvasDocument {
  return { version: 1, catalogId: 'difm', rootId: spec.root, title: spec.title,
    nodes: spec.nodes.map((node) => ({ ...node, label: label(node) })) };
}

/** Jini decides from the component name whether a node takes children; `Column` is a list container it knows.
 *  Its parent control also offers a block's own children, so those read as leaves here. */
export function parentDocument(draft: ViewDraft, moving: string, label: (node: ViewNode) => string): CanvasDocument {
  const document = pageDocument(draft, label);
  const inside = blockTree(draft, moving);
  return { ...document, nodes: document.nodes.map((node, index) =>
    ({ ...node, component: !inside.has(node.id) && viewContainers.has(draft.spec.nodes[index]!.component) ? 'Column' : 'Leaf' })) };
}
export const containerCatalog = {} as CanvasCatalog;

const jiniWords: Partial<Record<string, string>> = { 'Move up': 'Move block up', 'Move down': 'Move block down',
  'Remove component': 'Remove block', 'Parent component': 'Container' };

/** Jini's words for its controls, in this app's. */
export const blockWords = (t: Translate) => (text: string) => t(jiniWords[text] ?? text);

export function parentOf({ spec }: ViewDraft, id: string) {
  return spec.nodes.find((node) => node.children?.includes(id));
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

function moveBlock(draft: ViewDraft, edit: Extract<CanvasEdit, { kind: 'move' }>, tree: ReadonlySet<string>) {
  const target = draft.spec.nodes.find(({ id }) => id === edit.parentId);
  if (!target || !viewContainers.has(target.component) || tree.has(target.id)) throw new Error('Choose a container outside this block.');
  const previous = parentOf(draft, edit.id)!;
  previous.children = previous.children?.filter((id) => id !== edit.id);
  const children = [...target.children ?? []];
  children.splice(edit.index, 0, edit.id);
  target.children = children;
}

function removeBlock(draft: ViewDraft, id: string, tree: ReadonlySet<string>) {
  const previous = parentOf(draft, id)!;
  previous.children = previous.children?.filter((child) => child !== id);
  draft.spec.nodes = draft.spec.nodes.filter((node) => !tree.has(node.id));
  draft.bindings = draft.bindings.filter(({ node }) => !tree.has(node));
}

/** Applies a move or a removal from Jini's controls to the draft, in place. The root stays. */
export function applyBlockEdit(draft: ViewDraft, edit: CanvasEdit) {
  if (edit.kind !== 'move' && edit.kind !== 'remove') throw new Error('Could not change the layout.');
  if (!parentOf(draft, edit.id)) return;
  const tree = blockTree(draft, edit.id);
  if (edit.kind === 'move') moveBlock(draft, edit, tree);
  else removeBlock(draft, edit.id, tree);
}
