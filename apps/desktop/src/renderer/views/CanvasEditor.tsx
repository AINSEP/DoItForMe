import { operationError } from '@difm/contracts';
import { rebaseCanvas } from './rebase-canvas.ts';
import type { useT as useTranslation } from '@jini-ai/ui';
import { Button } from '@jini-ai/ui-kit/react';
import { selectAssistantObject } from '../assistant-context.ts';
import { EmbeddedSource } from './EmbeddedSource.tsx';
import { useState, type ComponentProps, type ComponentType, type FormEvent } from 'react';
import { hasUnparsedInput } from '@jini-ai/canvas/settings-form';
import { applyBlockEdit, blockProblems, blockWords, containerCatalog, pageDocument, parentDocument, parentOf, type BlockSources } from '@difm/views-design/react';
import { CanvasNodeControls, CanvasParentControl } from '@jini-ai/canvas/views';
import { componentName, viewContainers, type ViewComponent } from '../../contracts/view-catalog.ts';
import { checkViewDraft, draftOf, type PersistedView, type ViewDraft, type ViewNode, type ViewsBridge } from '../../contracts/views.ts';
import { addBlock, changeBlock } from './canvas-draft.ts';
import { PageDialog } from './PageDialog.tsx';
import type { ViewCanvas } from './ViewCanvas.tsx';
import { BlockFields, ViewEditor } from './ViewEditor.tsx';

type DraftEdit = { draft: ViewDraft; base: ViewDraft; revision: number };
type Selection = { dialog?: ViewNode; active: string };
type Translate = ReturnType<typeof useTranslation>;

const componentLabels: Partial<Record<ViewComponent, string>> = {
  Stack: 'Stacked layout', Stat: 'Statistic', Markdown: 'Text block', DataTable: 'Data table',
  SlideDeck: 'Slide deck', DateTime: 'Date and time', Diff: 'Text comparison', McpUi: 'MCP widget',
};

function blockLabel(draft: ViewDraft, node: ViewNode, t: Translate) {
  if (node.label) return node.label;
  if (node.id === draft.spec.root && viewContainers.has(node.component)) return t('Page layout');
  return t(componentLabels[node.component] ?? node.component);
}

/** The settings being edited. Half-typed text stays in its own field, so nothing typed there is lost. */
function useBlockDraft(draft: ViewDraft, node: ViewNode) {
  const [{ props, bindings }, change] = useState(() => ({ props: node.props, bindings: draft.bindings.filter((binding) => binding.node === node.id) }));
  return { props, bindings, change };
}

type BlockDraft = ReturnType<typeof useBlockDraft>;

/** What Apply would save, or the reason it cannot. */
function blockChange({ form, node, block, widgets }: {
  form: HTMLFormElement; node: ViewNode; block: BlockDraft; widgets: BlockSources['widgets'];
}) {
  const embedded = editorComponent(node.component);
  if (embedded) return { props: editorProperties(new FormData(form)), bindings: block.bindings };
  if (hasUnparsedInput({ element: form })) throw new Error('Finish the field that is not valid JSON.');
  const problem = blockProblems({ component: node.component, props: block.props, bindings: block.bindings }, widgets)[0];
  if (problem) throw new Error(`${problem.path.join('.')}: ${problem.message}`);
  return { props: block.props, bindings: block.bindings };
}

/** Jini's container control over the choice waiting for Apply, so Cancel leaves the block where it was. */
function ContainerPicker({ draft, node, parent, choose, t }: {
  draft: ViewDraft; node: ViewNode; parent: string; choose(parent: string): void; t: Translate;
}) {
  const shown = structuredClone(draft);
  if (parentOf(draft, node.id)?.id !== parent) applyBlockEdit(shown, { kind: 'move', id: node.id, parentId: parent, index: draft.spec.nodes.length });
  const document = parentDocument(shown, node.id, (item) => blockLabel(shown, item, t));
  return <CanvasParentControl document={document} node={document.nodes.find(({ id }) => id === node.id)!} catalog={containerCatalog}
    translate={blockWords(t)} apply={(edit) => { if (edit.kind === 'move') choose(edit.parentId); return true; }} />;
}

function EditorSettings({ node, kind, t }: { node: ViewNode; kind: 'Spreadsheet' | 'Document'; t: ReturnType<typeof useTranslation> }) {
  return <><label>{t('Editor title')} <input name="editorTitle" defaultValue={String(node.props['title'] ?? '')} maxLength={120} /></label>
    <EmbeddedSource kind={kind} initial={String(node.props['reference'] ?? '')} /></>;
}

function BlockSettings({ draft, node, close, apply, validation, useT, useBlockSources, useDraftHook = useBlockDraft }: {
  useT: typeof useTranslation; useBlockSources: () => BlockSources; useDraftHook?: typeof useBlockDraft;
  draft: ViewDraft; node: ViewNode; validation: string; close: () => void; apply: (edit: (next: ViewDraft) => void) => boolean;
}) {
  const t = useT();
  const block = useDraftHook(draft, node);
  const sources = useBlockSources();
  const embedded = editorComponent(node.component);
  const [error, report] = useState('');
  const [parent, setParent] = useState(() => parentOf(draft, node.id)?.id ?? '');
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const inputs = new FormData(event.currentTarget);
    const label = String(inputs.get('label') ?? '').trim() || undefined;
    try {
      const { props, bindings } = blockChange({ form: event.currentTarget, node, block, widgets: sources.widgets });
      if (apply((next) => changeBlock(next, { ...node, label, props }, bindings.map((source) => ({ ...source, node: node.id })), parent))) close();
    } catch (problem) { report(operationError({ error: problem, fallback: 'Could not configure the component.' })); }
  };
  return <PageDialog title={t('Configure {component}', { component: blockLabel(draft, node, t) })} close={close}>
    <form className="difm-block-settings" onSubmit={submit}>
      <label>{t('Component label')} <input name="label" defaultValue={node.label} maxLength={120} /></label>
      <ContainerPicker draft={draft} node={node} parent={parent} choose={setParent} t={t} />
      {embedded ? <EditorSettings node={node} kind={embedded} t={t} />
        : <BlockFields node={node} props={block.props} bindings={block.bindings} params={draft.params} sources={sources} t={t}
          change={block.change} />}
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

function AddBlock({ add, useT }: { add: (component: ViewComponent) => void; useT: typeof useTranslation }) {
  const t = useT();
  const [component, select] = useState<ViewComponent>('Markdown');
  return <div className="difm-view-controls">
    <label>{t('Component')} <select value={component} onChange={(event) => select(componentName.parse(event.currentTarget.value))}>
      {componentName.options.map((name) => <option key={name} value={name}>{t(componentLabels[name] ?? name)}</option>)}
    </select></label>
    <Button variant="secondary" className="difm-button" onPress={() => add(component)}>{t('Add component')}</Button>
  </div>;
}

function BlockToolbar({ draft, node, choose, run, useT }: {
  useT: typeof useTranslation;
  draft: ViewDraft; node: ViewNode; choose: (selection: Selection) => void; run: (edit: (next: ViewDraft) => void) => boolean;
}) {
  const t = useT();
  const parent = parentOf(draft, node.id);
  const label = blockLabel(draft, node, t);
  const document = pageDocument(draft);
  return <div className="difm-view-controls difm-block-toolbar" role="group" aria-label={t('Edit {id}', { id: label })}>
    <Button variant="secondary" className="difm-button" onPress={() => choose({ active: node.id, dialog: node })}>{label}</Button>
    {parent && <CanvasNodeControls document={document} node={document.nodes.find(({ id }) => id === node.id)!} translate={blockWords(t)}
      apply={(edit) => {
        const done = run((next) => applyBlockEdit(next, edit));
        if (done) choose({ active: edit.kind === 'remove' ? parent.id : node.id });
        return done;
      }} />}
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

export function useCanvasEdit(view: PersistedView) {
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
    } catch (problem) { report(operationError({ error: problem, fallback: 'Could not change the layout.' })); return false; }
  };
  const reload = () => {
    setEdit(draftEdit(view));
    choose({ active: view.spec.root });
    report('');
  };
  return { edit, selection, choose, error, report, modify, reload };
}

type UseCanvasEdit = typeof useCanvasEdit;

export function CanvasEditor({ bridge, view, close, save, useT, useBlockSources, useCanvasEdit, Canvas }: {
  useT: typeof useTranslation; useBlockSources: () => BlockSources; useCanvasEdit: UseCanvasEdit; Canvas: ComponentType<Omit<ComponentProps<typeof ViewCanvas>, 'hooks'>>;
  bridge: ViewsBridge; view: PersistedView; close: () => void; save: (draft: ViewDraft, revision: number) => Promise<void>;
}) {
  const t = useT();
  const editor = useCanvasEdit(view);
  const { edit, selection, choose, error, report, modify, reload } = editor;
  const [working, setWorking] = useState(false);
  const [advanced, showAdvanced] = useState(false);
  const stale = view.revision !== edit.revision;
  const selected = edit.draft.spec.nodes.find(({ id }) => id === selection.active);
  const insertionPoint = selected ?? edit.draft.spec.nodes.find(({ id }) => id === edit.draft.spec.root);
  const container = insertionPoint && (viewContainers.has(insertionPoint.component) ? insertionPoint : parentOf(edit.draft, insertionPoint.id));
  const destination = container ? blockLabel(edit.draft, container, t) : t('Page layout');
  const commit = async () => {
    setWorking(true);
    report('');
    try { await save(edit.draft, edit.revision); }
    catch (problem) { report(operationError({ error: problem, fallback: 'Could not save the layout.' })); }
    finally { setWorking(false); }
  };
  if (advanced) return <ViewEditor view={view} initial={edit.draft} onClose={() => showAdvanced(false)} onSave={async (draft, revision) => {
    await save(draft, revision ?? edit.revision);
  }} />;
  return <div className="difm-view-editor">
    <div className="difm-view-controls">
      <AddBlock useT={useT} add={(component) => {
        const target = insertionPoint?.id ?? edit.draft.spec.root;
        let id = target;
        if (modify((next) => { id = addBlock(next, component, target); })) choose({ active: id });
      }} />
      <button type="button" className="difm-button" disabled={stale} onClick={() => showAdvanced(true)}>{t('Edit title and fields')}</button>
      <button type="button" className="difm-button" disabled={working || stale} onClick={() => void commit()}>{t('Save layout')}</button>
      <button type="button" className="difm-button" onClick={close}>{t('Cancel editing')}</button>
    </div>
    <p>{t('New components go in {container}.', { container: destination })}</p>
    {stale && <p role="status">{t('This page has a newer revision.')} <button type="button" onClick={reload}>{t('Load latest and discard draft')}</button></p>}
    {error && <p role="alert">{error}</p>}
    <Canvas bridge={bridge} view={{ ...view, ...edit.draft }} visible={false} preview fixture
      decorate={(node) => <BlockToolbar useT={useT} draft={edit.draft} node={node} choose={(next) => {
        selectAssistantObject({ id: view.id, kind: 'component', node: node.id, title: blockLabel(edit.draft, node, t) });
        choose(next);
      }} run={modify} />} />
    {selection.dialog && <BlockSettings useT={useT} useBlockSources={useBlockSources} key={selection.dialog.id} draft={edit.draft} node={selection.dialog} validation={error}
      close={() => choose({ active: selection.active })} apply={modify} />}
  </div>;
}
