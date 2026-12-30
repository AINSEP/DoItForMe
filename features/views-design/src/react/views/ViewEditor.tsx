import { operationError } from '@difm/contracts';
import type { ComponentType, FormEventHandler, ReactNode } from 'react';
import type { Translate } from '../types.ts';
import { hasUnparsedInput } from '@jini-ai/canvas/settings-form';
import { useState, type FormEvent } from 'react';
import { z } from 'zod';
import { componentName, componentSlots, viewCatalog, viewDraft, type ViewComponent } from '@difm/contracts';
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
    case 'Image': return { reference: 'LIB:REPLACE_WITH_LIBRARY_ID', alt: t('Image description') };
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

function appendComponent(source: string, component: ViewComponent, props: ViewDraft['params']) {
  const draft = structuredClone(JSON.parse(source)) as ViewDraft;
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
  return JSON.stringify(draft, null, 2);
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
      {componentName.options.map((name) => <option key={name} value={name}>{t(name)}</option>)}
    </select></label>
    {slides && <DeckPicker t={t} deckId={deckId} select={setDeckId} list={decks} />}
    <button type="button" className="difm-button" disabled={slides && !deckId}
      onClick={() => add(component, slides ? { deckId } : defaultProps(component, t))}>{t('Add component')}</button>
    <details><summary>{t('{component} schema', { component: t(component) })}</summary><pre>{JSON.stringify(z.toJSONSchema(viewCatalog[component]), null, 2)}</pre></details>
  </div>;
}

function parsedDraft(source: string) {
  try { return viewDraft.safeParse(JSON.parse(source)).data; }
  catch (error) { if (!(error instanceof SyntaxError)) throw error; return undefined; }
}

/** The text stays the draft, so nothing typed is lost. While it does not parse, the fields show the last draft, disabled. */
function useFields(source: string) {
  const current = parsedDraft(source);
  const [last, setLast] = useState(current);
  if (current && JSON.stringify(current) !== JSON.stringify(last)) setLast(current);
  return { draft: current ?? last, broken: !current };
}

function NodeFields({ draft, index, sources, t, edit }: { draft: ViewDraft; index: number; sources: BlockSources; t: Translate; edit(draft: ViewDraft): void }) {
  const node = draft.spec.nodes[index]!;
  const own = draft.bindings.filter((binding) => binding.node === node.id);
  return <fieldset>
    <legend>{node.label ?? node.id} · {t(node.component)}</legend>
    <BlockFields node={node} props={node.props} bindings={own} params={draft.params} sources={sources} t={t} change={({ props, bindings }) => edit({
      ...draft, spec: { ...draft.spec, nodes: draft.spec.nodes.map((old) => old === node ? { ...node, props } : old) },
      bindings: [...draft.bindings.filter((binding) => binding.node !== node.id), ...bindings],
    })} />
  </fieldset>;
}

function DraftFields({ source, setSource, sources, t, settingsOnly, parameterRevision, useFieldsHook = useFields }: {
  source: string; setSource(source: string): void; sources: BlockSources; t: Translate; settingsOnly?: boolean | undefined; parameterRevision: number;
  useFieldsHook?: typeof useFields;
}) {
  const { draft, broken } = useFieldsHook(source);
  if (!draft) return null;
  const edit = (next: ViewDraft) => setSource(JSON.stringify(next, null, 2));
  return <fieldset className="difm-view-fields" disabled={broken}>
    {!settingsOnly && <label>{t('View title')} <input value={draft.spec.title} maxLength={120}
      onChange={(event) => edit({ ...draft, spec: { ...draft.spec, title: event.currentTarget.value } })} /></label>}
    <PageParameterFields key={parameterRevision} params={draft.params} t={t} change={(params) => edit({ ...draft, params })} />
    {!settingsOnly && draft.spec.nodes.map((node, index) => <NodeFields key={node.id} draft={draft} index={index} sources={sources} t={t} edit={edit} />)}
  </fieldset>;
}

function EditorFields({ ui, add, revision, settingsOnly, editJson, ...fields }: {
  ui: ViewEditorUi; add(component: ViewComponent, props: ViewDraft['params']): void;
  revision: number | undefined; settingsOnly: boolean | undefined; editJson(source: string): void; parameterRevision: number;
  source: string; setSource(source: string): void; sources: BlockSources;
}) {
  const { t } = ui;
  return <>
    {!settingsOnly && <ComponentPicker ui={ui} add={add} />}
    <DraftFields key={revision} {...fields} t={t} settingsOnly={settingsOnly} />
    {!settingsOnly && <details open={!parsedDraft(fields.source) || undefined}><summary>{t('Layout, data and settings as JSON')}</summary>
      <label htmlFor="difm-view-source">{t('View JSON')}</label>
      <textarea id="difm-view-source" spellCheck={false} rows={18} value={fields.source} onChange={(event) => editJson(event.currentTarget.value)} />
    </details>}
  </>;
}

/** Why the draft cannot be saved from what is on screen, before the view's own checks run. */
function fieldProblem(form: HTMLFormElement, source: string, { widgets }: BlockSources) {
  if (hasUnparsedInput({ element: form })) return 'Finish the field that is not valid JSON.';
  const draft = parsedDraft(source);
  const problem = draft?.spec.nodes.flatMap((node) => {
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
  const [source, setSource] = useState(() => JSON.stringify(initial ?? (view ? draftOf(view) : blank(t)), null, 2));
  const [parameterRevision, setParameterRevision] = useState(0);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const stale = original !== view?.revision;
  const sources = ui.useBlockSources();
  const editJson = (next: string) => {
    setSource(next);
    if (parsedDraft(next)) {
      setParameterRevision((revision) => revision + 1);
      setStatus('');
    }
  };
  const add = (component: ViewComponent, props: ViewDraft['params']) => {
    try { setSource(appendComponent(source, component, props)); setStatus(''); }
    catch (error) { setStatus(operationError({ error, fallback: 'Fix the view JSON before adding a component.' })); }
  };
  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy || stale) return;
    const problem = pageParameterProblem(event.currentTarget) ?? fieldProblem(event.currentTarget, source, sources);
    setStatus(problem ?? '');
    if (problem) return;
    setBusy(true);
    try { await onSave(checkViewDraft(JSON.parse(source)), original); }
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
          setSource(JSON.stringify(draftOf(view), null, 2)); setOriginal(view.revision); setStatus('');
        }}>{t('Load latest and discard draft')}</button></p>}
        <EditorFields ui={ui} add={add} source={source} setSource={setSource} sources={sources} revision={original} settingsOnly={settingsOnly}
          parameterRevision={parameterRevision} editJson={editJson} />
      </fieldset>
      {status && <p role="alert">{t(status)}</p>}
    </DialogForm>
  </WorkspaceDialog>;
}
