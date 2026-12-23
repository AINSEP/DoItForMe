import { rebaseCanvas } from './rebase-canvas.ts';
import { useT } from '@jini-ai/ui';
import { selectAssistantObject } from '../assistant-context.ts';
import { EmbeddedSource } from './EmbeddedSource.tsx';
import { useState, type FormEvent } from 'react';
import { hasUnparsedInput } from '@jini-ai/canvas/settings-form';
import { blockProblems } from '@difm/views-design/react';
import { componentName, componentSlots, viewContainers, type ViewComponent } from '../../contracts/view-catalog.ts';
import { checkViewDraft, draftOf, type PersistedView, type ViewDraft, type ViewNode, type ViewsBridge } from '../../contracts/views.ts';
import { addBlock, blockTree, changeBlock, moveBlock, parentOf, removeBlock } from './canvas-draft.ts';
import { PageDialog } from './PageDialog.tsx';
import { ViewCanvas } from './ViewCanvas.tsx';
import { BlockFields, useBlockSources, ViewEditor } from './ViewEditor.tsx';
import { describeError } from './live-data.ts';

type DraftEdit = { draft: ViewDraft; base: ViewDraft; revision: number };
type Selection = { dialog?: ViewNode; active: string };

function BindingsInput({ node, value, change }: { node: ViewNode; value: string; change(value: string): void }) {
  const t = useT();
  const slots = Object.keys(componentSlots(node.component)).filter((slot) => slot !== 'action' && slot !== 'onChange');
  return <details><summary>{t('Bindings')}</summary>
    <label>{t('Bindings')} <textarea name="bindings" rows={8} spellCheck={false} value={value}
      onChange={(event) => change(event.currentTarget.value)} aria-describedby="difm-binding-slots" /></label>
    <p id="difm-binding-slots">{node.component === 'Widget' ? t('Use the widget’s declared binding slots.') : t('Bindable slots include {value1}.', { value1: slots.join(', ') || 'no slots' })}</p>
  </details>;
}

function parsedBindings(source: string): ViewDraft['bindings'] | undefined {
  try {
    const value: unknown = JSON.parse(source);
    return Array.isArray(value) ? value as ViewDraft['bindings'] : undefined;
  } catch { return undefined; }
}

/** The settings being edited. Bindings stay text, so what is typed there is never lost. */
function useBlockDraft(draft: ViewDraft, node: ViewNode) {
  const [props, setProps] = useState(node.props);
  const [source, setSource] = useState(() => JSON.stringify(
    draft.bindings.filter((binding) => binding.node === node.id).map(({ node: _node, ...binding }) => binding), null, 2));
  const bindings = parsedBindings(source);
  const change = (next: { props: ViewNode['props']; bindings: ViewDraft['bindings'] }) => {
    setProps(next.props);
    if (bindings) setSource(JSON.stringify(next.bindings.map(({ node: _node, ...binding }) => binding), null, 2));
  };
  return { props, source, setSource, bindings: bindings?.map((binding) => ({ ...binding, node: node.id })), change };
}

type BlockDraft = ReturnType<typeof useBlockDraft>;

function PropertyFields({ draft, node, block, sources }: {
  draft: ViewDraft; node: ViewNode; block: BlockDraft; sources: ReturnType<typeof useBlockSources>;
}) {
  return <>
    <BlockFields node={node} props={block.props} bindings={block.bindings ?? []} params={draft.params} sources={sources} change={block.change} />
    <BindingsInput node={node} value={block.source} change={block.setSource} />
  </>;
}

/** What Apply would save, or the reason it cannot. */
function blockChange({ form, node, block, widgets }: {
  form: HTMLFormElement; node: ViewNode; block: BlockDraft; widgets: ReturnType<typeof useBlockSources>['widgets'];
}) {
  const embedded = editorComponent(node.component);
  if (embedded) return { props: editorProperties(new FormData(form)), bindings: block.bindings ?? [] };
  if (hasUnparsedInput({ element: form })) throw new Error('Finish the field that is not valid JSON.');
  if (!block.bindings) throw new Error('Enter a JSON array of bindings.');
  const problem = blockProblems({ component: node.component, props: block.props, bindings: block.bindings }, widgets)[0];
  if (problem) throw new Error(`${problem.path.join('.')}: ${problem.message}`);
  return { props: block.props, bindings: block.bindings };
}

function ContainerPicker({ draft, node, t }: { draft: ViewDraft; node: ViewNode; t: ReturnType<typeof useT> }) {
  const excluded = blockTree(draft, node.id);
  const containers = draft.spec.nodes.filter(({ id, component }) => !excluded.has(id) && viewContainers.has(component));
  const parent = parentOf(draft, node.id)?.id;
  if (!parent) return null;
  return <label>{t('Container')} <select name="parent" defaultValue={parent}>
    {containers.map(({ id, label, component }) => <option key={id} value={id}>{label ?? id} ({component})</option>)}
  </select></label>;
}

function EditorSettings({ node, kind, t }: { node: ViewNode; kind: 'Spreadsheet' | 'Document'; t: ReturnType<typeof useT> }) {
  return <><label>{t('Editor title')} <input name="editorTitle" defaultValue={String(node.props['title'] ?? '')} maxLength={120} /></label>
    <EmbeddedSource kind={kind} initial={String(node.props['reference'] ?? '')} /></>;
}

function BlockSettings({ draft, node, close, apply, validation, useDraftHook = useBlockDraft, useSourcesHook = useBlockSources }: {
  draft: ViewDraft; node: ViewNode; validation: string; close: () => void; apply: (edit: (next: ViewDraft) => void) => boolean;
  useDraftHook?: typeof useBlockDraft; useSourcesHook?: typeof useBlockSources;
}) {
  const t = useT();
  const block = useDraftHook(draft, node);
  const sources = useSourcesHook();
  const embedded = editorComponent(node.component);
  const [error, report] = useState('');
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const inputs = new FormData(event.currentTarget);
    const label = String(inputs.get('label') ?? '').trim() || undefined;
    try {
      const { props, bindings } = blockChange({ form: event.currentTarget, node, block, widgets: sources.widgets });
      if (apply((next) => changeBlock(next, { ...node, label, props }, bindings.map((source) => ({ ...source, node: node.id })),
        String(inputs.get('parent') ?? '')))) close();
    } catch (problem) { report(describeError(problem, 'Could not configure the component.')); }
  };
  return <PageDialog title={t('Configure {component}', { component: node.component })} close={close}>
    <form className="difm-block-settings" onSubmit={submit}>
      <label>{t('Component label')} <input name="label" defaultValue={node.label} maxLength={120} /></label>
      <ContainerPicker draft={draft} node={node} t={t} />
      {embedded ? <EditorSettings node={node} kind={embedded} t={t} /> : <PropertyFields draft={draft} node={node} block={block} sources={sources} />}
      {(error || validation) && <p role="alert">{error || validation}</p>}
      <div className="difm-view-controls"><button className="difm-button" type="submit">{t('Apply component changes')}</button>
        <button className="difm-button" type="button" onClick={close}>{t('Cancel')}</button></div>
    </form>
  </PageDialog>;
}

function editorComponent(component: ViewComponent) {
  return component === 'Spreadsheet' || component === 'Document' ? component : undefined;
}

function editorProperties(inputs: FormData) {
  const title = String(inputs.get('editorTitle') ?? '').trim();
  const reference = String(inputs.get('reference') ?? '').trim();
  return { ...(title ? { title } : {}), ...(reference ? { reference } : {}) };
}

function AddBlock({ add }: { add: (component: ViewComponent) => void }) {
  const t = useT();
  const [component, select] = useState<ViewComponent>('Markdown');
  return <div className="difm-view-controls">
    <label>{t('Component')} <select value={component} onChange={(event) => select(componentName.parse(event.currentTarget.value))}>
      {componentName.options.map((name) => <option key={name}>{name}</option>)}
    </select></label>
    <button type="button" className="difm-button" onClick={() => add(component)}>{t('Add component')}</button>
  </div>;
}

function BlockToolbar({ draft, node, choose, run }: {
  draft: ViewDraft; node: ViewNode; choose: (selection: Selection) => void; run: (edit: (next: ViewDraft) => void) => boolean;
}) {
  const t = useT();
  const siblings = parentOf(draft, node.id)?.children ?? [];
  const index = siblings.indexOf(node.id);
  const move = (offset: number) => {
    if (run((next) => moveBlock(next, node.id, offset))) choose({ active: node.id });
  };
  return <div className="difm-view-controls difm-block-toolbar" aria-label={t('Edit {id}', { id: node.label ?? node.id })}>
    <button type="button" className="difm-button" onClick={() => choose({ active: node.id, dialog: node })}>
      {node.label ?? node.id} <small>· {node.component}</small>
    </button>
    <button type="button" className="difm-button" disabled={index <= 0} onClick={() => move(-1)}>{t('Move block up')}</button>
    <button type="button" className="difm-button" disabled={index < 0 || index >= siblings.length - 1} onClick={() => move(1)}>{t('Move block down')}</button>
    <button type="button" className="difm-button" disabled={index < 0} onClick={() => {
      let parent = draft.spec.root;
      if (run((next) => { parent = removeBlock(next, node); })) choose({ active: parent });
    }}>{t('Remove block')}</button>
  </div>;
}

function draftEdit(view: PersistedView) {
  const base = draftOf(view);
  return { base, draft: base, revision: view.revision };
}

function refreshCanvasEdit(edit: DraftEdit, view: PersistedView) {
  if (edit.revision === view.revision) return edit;
  const current = draftEdit(view);
  const draft = rebaseCanvas(edit.base, edit.draft, current.base);
  return draft ? { ...current, draft } : edit;
}

function useCanvasEdit(view: PersistedView) {
  const [savedDraft, setEdit] = useState<DraftEdit>(() => draftEdit(view));
  const edit = refreshCanvasEdit(savedDraft, view);
  const [selection, choose] = useState<Selection>({ active: edit.draft.spec.root });
  const [error, report] = useState('');
  const modify = (apply: (next: ViewDraft) => void) => {
    try {
      const next = structuredClone(edit.draft);
      apply(next);
      setEdit({ ...edit, draft: checkViewDraft(next) });
      report('');
      return true;
    } catch (problem) { report(describeError(problem, 'Could not change the layout.')); return false; }
  };
  const reload = () => {
    setEdit(draftEdit(view));
    choose({ active: view.spec.root });
    report('');
  };
  return { edit, selection, choose, error, report, modify, reload };
}

export function CanvasEditor({ bridge, view, close, save }: {
  bridge: ViewsBridge; view: PersistedView; close: () => void; save: (draft: ViewDraft, revision: number) => Promise<void>;
}) {
  const t = useT();
  const editor = useCanvasEdit(view);
  const { edit, selection, choose, error, report, modify, reload } = editor;
  const [working, setWorking] = useState(false);
  const [advanced, showAdvanced] = useState(false);
  const stale = view.revision !== edit.revision;
  const commit = async () => {
    setWorking(true);
    report('');
    try { await save(edit.draft, edit.revision); }
    catch (problem) { report(describeError(problem, 'Could not save the layout.')); }
    finally { setWorking(false); }
  };
  if (advanced) return <ViewEditor view={view} initial={edit.draft} onClose={() => showAdvanced(false)} onSave={async (draft, revision) => {
    await save(draft, revision ?? edit.revision);
  }} />;
  return <div className="difm-view-editor">
    <div className="difm-view-controls">
      <AddBlock add={(component) => {
        let id = selection.active;
        if (modify((next) => { id = addBlock(next, component, selection.active); })) choose({ active: id });
      }} />
      <button type="button" className="difm-button" disabled={stale} onClick={() => showAdvanced(true)}>{t('Open JSON editor')}</button>
      <button type="button" className="difm-button" disabled={working || stale} onClick={() => void commit()}>{t('Save layout')}</button>
      <button type="button" className="difm-button" onClick={close}>{t('Cancel editing')}</button>
    </div>
    <p>{t('Adding to')} <strong>{selection.active}</strong>{t('. Select a component to change the insertion point.')}</p>
    {stale && <p role="status">{t('This page has a newer revision.')} <button type="button" onClick={reload}>{t('Load latest and discard draft')}</button></p>}
    {error && <p role="alert">{error}</p>}
    <ViewCanvas bridge={bridge} view={{ ...view, ...edit.draft }} visible={false} preview fixture
      decorate={(node) => <BlockToolbar draft={edit.draft} node={node} choose={(next) => {
        selectAssistantObject({ id: view.id, kind: 'component', node: node.id, title: node.label ?? node.component });
        choose(next);
      }} run={modify} />} />
    {selection.dialog && <BlockSettings key={selection.dialog.id} draft={edit.draft} node={selection.dialog} validation={error}
      close={() => choose({ active: selection.active })} apply={modify} />}
  </div>;
}
