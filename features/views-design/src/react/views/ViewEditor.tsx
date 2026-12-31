import { operationError } from '@difm/contracts';
import type { ComponentType, FormEventHandler, ReactNode } from 'react';
import type { Translate } from '../types.ts';
import { SchemaForm, hasUnparsedInput } from '@jini-ai/canvas/settings-form';
import { CanvasNodeControls, CanvasParentControl } from '@jini-ai/canvas/views';
import type { CanvasEdit } from '@jini-ai/canvas/views/core';
import { applyBlockEdit, blockLabel, blockWords, componentTitle, containerCatalog, pageDocument, parentDocument } from './block-controls.ts';
import { useState, type FormEvent } from 'react';
import { componentName, componentSlots, type ViewComponent, type ViewNode } from '@difm/contracts';
import { checkViewDraft, draftOf, type PersistedView, type ViewDraft } from '@difm/contracts';
import { PageParameterFields, pageParameterProblem } from './PageParameterFields.tsx';
import { resolveNodeDisplay } from '../../core/node-display.ts';
import { BlockFields } from './BlockFields.tsx';
import { blockProblems, type BlockSources } from './block-schema.ts';

function blank(t: Translate): ViewDraft {
  return { spec: { title: t('Untitled view'), root: 'root', nodes: [{ id: 'root', component: 'Stack', props: {} }] },
    bindings: [], params: {} };
}

export function defaultProps(component: ViewComponent, t: Translate): ViewDraft['params'] {
  const action = { command: 'view.setParams', args: {} };
  const day = new Date().toISOString().slice(0, 10);
  switch (component) {
    case 'Grid': return { columns: 2 };
    case 'Stat': return { label: t('Total'), value: 0 };
    case 'Markdown': return { text: t('Enter Markdown here.') };
    // Like Collection below: a well-formed id that names nothing, so the block can be added before an image is chosen.
    case 'Image': return { reference: 'LIB:00000000-0000-4000-8000-000000000000', alt: t('Image description') };
    case 'DataTable': return { columns: [t('Name'), t('Value')], rows: [[t('Example'), 1]], editable: true };
    case 'Chart': return { style: 'line', rows: [{ name: t('Example'), value: 1 }] };
    case 'Button': return { label: t('Apply'), action };
    default: return otherDefaults(component, day, t);
  }
}

function otherDefaults(component: ViewComponent, day: string, t: Translate): ViewDraft['params'] {
  switch (component) {
    case 'Collection': return { collection: '00000000-0000-4000-8000-000000000000' };
    case 'List': return { items: [t('First item')] };
    case 'Checklist': return { items: [{ label: t('First item'), checked: false }] };
    case 'Form': return { fields: [{ name: 'text', label: t('Text'), kind: 'text' }],
      action: { command: 'view.setParams', args: { text: { $value: 'text' } } } };

    case 'Badge': return { label: t('Label') };
    case 'Diff': return { before: t('Before'), after: t('After') };
    case 'Widget': return { widget: 'plugin/widget', version: '1.0.0', config: {} };
    case 'McpUi': return { title: t('Widget'), resource: { uri: 'ui://example/widget', mimeType: 'text/html', text: `<p>${t('Widget content')}</p>` } };
    default: return dateDefaults(component, day, t);
  }
}

function dateDefaults(component: ViewComponent, day: string, t: Translate): ViewDraft['params'] {
  switch (component) {
    case 'DateTime': return { value: day };
    case 'Timeline': return { entries: [{ date: day, label: t('Event') }] };
    case 'Calendar': return { month: day.slice(0, 7), entries: [] };
    default: return {};
  }
}

function appendComponent(source: ViewDraft, component: ViewComponent, props: ViewDraft['params']) {
  const draft = structuredClone(source);
  const { nodes, root } = draft.spec;
  const used = new Set(nodes.map(({ id }) => id));
  const unique = (prefix: string) => {
    let index = 1;
    while (used.has(`${prefix}-${index}`)) index++;
    return `${prefix}-${index}`;
  };
  const node = { id: unique(component), component, props };
  const parent = nodes.find(({ id }) => id === root);
  if (parent?.component === 'Stack') parent.children = [...parent.children ?? [], node.id];
  else {
    draft.spec.root = unique('stack');
    nodes.push({ id: draft.spec.root, component: 'Stack', props: {}, children: [root, node.id] });
  }
  nodes.push(node);
  return draft;
}

function DeckPicker({ deckId, select, list, t }: { deckId: string; select: (id: string) => void; list: ReturnType<ViewEditorUi['useDeckList']>; t: Translate }) {
  return <label>{t('Slide deck')} <select value={deckId} onChange={(event) => select(event.currentTarget.value)}>
    <option value="">{list.value?.length ? t('Choose a deck') : t('No decks available')}</option>
    {list.value?.map(({ id, title }) => <option key={id} value={id}>{title}</option>)}
  </select>{list.error && <span role="alert">{list.error}</span>}</label>;
}

function ComponentPicker({ add, ui }: { ui: ViewEditorUi; add: (component: ViewComponent, props: ViewDraft['params']) => void }) {
  const { t } = ui;
  const [component, select] = useState<ViewComponent>('Markdown');
  const [deckId, setDeckId] = useState('');
  const slides = component === 'SlideDeck';
  const decks = ui.useDeckList(slides);
  return <div className="difm-view-component-picker">
    <label>{t('Component')}{' '}<select value={component} onChange={(event) => select(componentName.parse(event.currentTarget.value))}>
      {componentName.options.map((name) => <option key={name} value={name}>{componentTitle(name, t)}</option>)}
    </select></label>
    {slides && <DeckPicker t={t} deckId={deckId} select={setDeckId} list={decks} />}
    <button type="button" className="difm-button" disabled={slides && !deckId}
      onClick={() => add(component, slides ? { deckId } : defaultProps(component, t))}>{t('Add component')}</button>
  </div>;
}

/** A view's page settings, including new ones. A view's own editor adds, renames and removes them. */
function ParameterMap({ params, change, t }: { params: ViewDraft['params']; change(params: ViewDraft['params']): void; t: Translate }) {
  return <div className="difm-block-fields">
    <SchemaForm schema={{ type: 'object', properties: { params: { type: 'object', additionalProperties: true, title: t('Page settings') } } }}
      value={{ params }} translate={t} onChange={(next) => change(next['params'] as ViewDraft['params'])} />
  </div>;
}

function NodeFields({ draft, index, sources, t, edit }: { draft: ViewDraft; index: number; sources: BlockSources; t: Translate; edit(draft: ViewDraft): void }) {
  const node = draft.spec.nodes[index]!;
  const own = draft.bindings.filter((binding) => binding.node === node.id);
  const name = (item: ViewNode) => blockLabel(draft, item, t);
  const document = pageDocument(draft, name);
  const shown = document.nodes[index]!;
  const change = (next: ViewNode) => edit({ ...draft, spec: { ...draft.spec, nodes: draft.spec.nodes.map((old) => old === node ? next : old) } });
  const arrange = (step: CanvasEdit) => {
    const next = structuredClone(draft);
    applyBlockEdit(next, step);
    edit(next);
    return true;
  };
  return <fieldset>
    <legend>{node.label ? `${node.label} · ${componentTitle(node.component, t)}` : componentTitle(node.component, t)}</legend>
    <label>{t('Component label')} <input value={node.label ?? ''} maxLength={120} onChange={(event) => {
      const { label: _label, ...rest } = node;
      change({ ...rest, ...(event.currentTarget.value && { label: event.currentTarget.value }) });
    }} /></label>
    {node.id !== draft.spec.root && <div className="difm-view-controls difm-block-toolbar" role="group" aria-label={t('Edit {id}', { id: name(node) })}>
      <CanvasParentControl document={parentDocument(draft, node.id, name)} node={shown} catalog={containerCatalog} translate={blockWords(t)} apply={arrange} />
      <CanvasNodeControls document={document} node={shown} translate={blockWords(t)} apply={arrange} />
    </div>}
    <BlockFields node={node} props={node.props} bindings={own} params={draft.params} sources={sources} t={t} change={({ props, bindings }) => edit({
      ...draft, spec: { ...draft.spec, nodes: draft.spec.nodes.map((old) => old === node ? { ...node, props } : old) },
      bindings: [...draft.bindings.filter((binding) => binding.node !== node.id), ...bindings],
    })} />
  </fieldset>;
}

function DraftFields({ draft, edit, sources, t, settingsOnly }: {
  draft: ViewDraft; edit(draft: ViewDraft): void; sources: BlockSources; t: Translate; settingsOnly?: boolean | undefined;
}) {
  return <fieldset className="difm-view-fields">
    {!settingsOnly && <label>{t('View title')} <input value={draft.spec.title} maxLength={120}
      onChange={(event) => edit({ ...draft, spec: { ...draft.spec, title: event.currentTarget.value } })} /></label>}
    {settingsOnly ? <PageParameterFields params={draft.params} t={t} change={(params) => edit({ ...draft, params })} />
      : <ParameterMap params={draft.params} t={t} change={(params) => edit({ ...draft, params })} />}
    {!settingsOnly && draft.spec.nodes.map((node, index) => <NodeFields key={node.id} draft={draft} index={index} sources={sources} t={t} edit={edit} />)}
  </fieldset>;
}

function EditorFields({ ui, add, settingsOnly, ...fields }: {
  ui: ViewEditorUi; add(component: ViewComponent, props: ViewDraft['params']): void;
  draft: ViewDraft; edit(draft: ViewDraft): void; sources: BlockSources; settingsOnly?: boolean | undefined;
}) {
  return <>
    {!settingsOnly && <ComponentPicker ui={ui} add={add} />}
    <DraftFields {...fields} t={ui.t} settingsOnly={settingsOnly} />
  </>;
}

/** Why the draft cannot be saved from what is on screen, before the view's own checks run. */
function fieldProblem(form: HTMLFormElement, draft: ViewDraft, { widgets }: BlockSources) {
  if (hasUnparsedInput({ element: form })) return 'Finish the field that is not valid JSON.';
  const problem = draft.spec.nodes.flatMap((node) => {
    const bindings = draft.bindings.filter((binding) => binding.node === node.id);
    const props = node.component === 'Widget' ? node.props : resolveNodeDisplay(node, bindings, {}).props;
    if (node.component !== 'Widget') {
      // JSON Schema cannot express the save contract's string transforms.
      for (const [slot, schema] of Object.entries(componentSlots(node.component))) {
        if (!Object.hasOwn(props, slot)) continue;
        const normalized = schema.safeParse(props[slot]);
        if (normalized.success) props[slot] = normalized.data as ViewDraft['params'][string];
      }
    }
    return blockProblems({ component: node.component, props, bindings }, widgets);
  })[0];
  return problem && 'Fix the marked fields before saving.';
}

type ViewEditorUi = {
  t: Translate;
  useBlockSources(): BlockSources;
  useDeckList(enabled: boolean): { value?: { id: string; title: string }[]; error: string };
  WorkspaceDialog: ComponentType<{ title: string; size: 'large'; pending: boolean; onClose(): void; children: ReactNode }>;
  DialogForm: ComponentType<{ onSubmit: FormEventHandler<HTMLFormElement>; actions: ReactNode; children: ReactNode }>;
};

export function ViewEditor({ view, initial, settingsOnly, onClose, onSave, ui }: {
  ui: ViewEditorUi; view?: PersistedView; initial?: ViewDraft; settingsOnly?: boolean; onClose: () => void; onSave: (draft: ViewDraft, revision?: number) => Promise<void>;
}) {
  const { t, WorkspaceDialog, DialogForm } = ui;
  const [original, setOriginal] = useState(view?.revision);
  // The fields edit the draft itself. Half-typed text stays in its own field, so nothing typed is lost.
  const [draft, setDraft] = useState<ViewDraft>(() => structuredClone(initial ?? (view ? draftOf(view) : blank(t))));
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const stale = original !== view?.revision;
  const sources = ui.useBlockSources();
  const add = (component: ViewComponent, props: ViewDraft['params']) => {
    setDraft(appendComponent(draft, component, props));
    setStatus('');
  };
  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy || stale) return;
    const problem = pageParameterProblem(event.currentTarget) ?? fieldProblem(event.currentTarget, draft, sources);
    setStatus(problem ?? '');
    if (problem) return;
    setBusy(true);
    try { await onSave(checkViewDraft(draft), original); }
    catch (error) { setStatus(operationError({ error, fallback: 'Could not save the view.' })); }
    finally { setBusy(false); }
  };
  return <WorkspaceDialog title={t(settingsOnly ? 'Page settings' : view ? 'Edit view' : 'New view')} size="large" pending={busy} onClose={onClose}>
    <DialogForm onSubmit={(event) => void save(event)} actions={<>
      <button type="button" className="difm-button" disabled={busy} onClick={onClose}>{t('Cancel')}</button>
      <button type="submit" className="difm-button is-primary" disabled={busy || stale}>{t(view ? 'Save edits' : 'Create view')}</button>
    </>}>
      <fieldset className="difm-view-editor" disabled={busy}>
        {stale && view && <p role="status">{t('A newer revision is available.')} <button type="button" className="difm-button" onClick={() => {
          setDraft(draftOf(view)); setOriginal(view.revision); setStatus('');
        }}>{t('Load latest and discard draft')}</button></p>}
        <EditorFields key={original} ui={ui} add={add} draft={draft} edit={setDraft} sources={sources} settingsOnly={settingsOnly} />
      </fieldset>
      {status && <p role="alert">{t(status)}</p>}
    </DialogForm>
  </WorkspaceDialog>;
}
