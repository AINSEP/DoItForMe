import { operationError } from '@difm/contracts';
import { rebaseCanvas } from './rebase-canvas.ts';
import type { useT as useTranslation } from '@jini-ai/ui';
import { selectAssistantObject } from '../assistant-context.ts';
import { EmbeddedSource } from './EmbeddedSource.tsx';
import { useState, type ComponentProps, type ComponentType, type FormEvent } from 'react';
import { componentName, componentSlots, viewContainers, type ViewComponent } from '../../contracts/view-catalog.ts';
import { checkViewDraft, draftOf, type PersistedView, type ViewDraft, type ViewNode, type ViewsBridge } from '../../contracts/views.ts';
import { addBlock, blockTree, changeBlock, moveBlock, parentOf, removeBlock } from './canvas-draft.ts';
import { PageDialog } from './PageDialog.tsx';
import type { ViewCanvas } from './ViewCanvas.tsx';
import { ViewEditor } from './ViewEditor.tsx';

type DraftEdit = { draft: ViewDraft; base: ViewDraft; revision: number };
type Selection = { dialog?: ViewNode; active: string };

function BindingsInput({ node, value, useT }: { node: ViewNode; value: string; useT: typeof useTranslation }) {
  const t = useT();
  const slots = Object.keys(componentSlots(node.component)).filter((slot) => slot !== 'action' && slot !== 'onChange');
  return <>
    <label>{t('Bindings')} <textarea name="bindings" rows={8} spellCheck={false} defaultValue={value}
      aria-describedby="difm-binding-slots" /></label>
    <p id="difm-binding-slots">{node.component === 'Widget' ? t('Use the widget’s declared binding slots.') : t('Bindable slots include {value1}.', { value1: slots.join(', ') || 'no slots' })}</p>
  </>;
}

function BlockSettings({ draft, node, close, apply, validation, useT }: {
  useT: typeof useTranslation;
  draft: ViewDraft; node: ViewNode; validation: string; close: () => void; apply: (edit: (next: ViewDraft) => void) => boolean;
}) {
  const t = useT();
  const bindings = draft.bindings.filter((binding) => binding.node === node.id).map(({ node: _node, ...binding }) => binding);
  const embedded = editorComponent(node.component);
  const [error, report] = useState('');
  const excluded = blockTree(draft, node.id);
  const containers = draft.spec.nodes.filter(({ id, component }) => !excluded.has(id) && viewContainers.has(component));
  const parent = parentOf(draft, node.id)?.id;
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const inputs = new FormData(event.currentTarget);
    const label = String(inputs.get('label') ?? '').trim() || undefined;
    try {
      const props = embedded ? editorProperties(inputs) : JSON.parse(String(inputs.get('props')));
      const sources = embedded ? bindings : JSON.parse(String(inputs.get('bindings')));
      if (!Array.isArray(sources)) throw new Error('Enter a JSON array of bindings.');
      if (apply((next) => changeBlock(next, { ...node, label, props }, sources.map((source) => ({ ...source, node: node.id })),
        String(inputs.get('parent') ?? '')))) close();
    } catch (problem) { report(operationError({ error: problem, fallback: 'Could not configure the component.' })); }
  };
  return <PageDialog title={t('Configure {component}', { component: node.component })} close={close}>
    <form className="difm-block-settings" onSubmit={submit}>
      <label>{t('Component label')} <input name="label" defaultValue={node.label} maxLength={120} /></label>
      {parent && <label>{t('Container')} <select name="parent" defaultValue={parent}>
        {containers.map(({ id, label, component }) => <option key={id} value={id}>{label ?? id} ({component})</option>)}
      </select></label>}
      {embedded ? <><label>{t('Editor title')} <input name="editorTitle" defaultValue={String(node.props['title'] ?? '')} maxLength={120} /></label>
        <EmbeddedSource kind={embedded} initial={String(node.props['reference'] ?? '')} /></> : <>
      <label>{t('Properties')} <textarea name="props" rows={7} spellCheck={false} defaultValue={JSON.stringify(node.props, null, 2)} /></label>
      <BindingsInput useT={useT} node={node} value={JSON.stringify(bindings, null, 2)} /></>}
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
      {componentName.options.map((name) => <option key={name}>{name}</option>)}
    </select></label>
    <button type="button" className="difm-button" onClick={() => add(component)}>{t('Add component')}</button>
  </div>;
}

function BlockToolbar({ draft, node, choose, run, useT }: {
  useT: typeof useTranslation;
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

export function CanvasEditor({ bridge, view, close, save, useT, useCanvasEdit, Canvas }: {
  useT: typeof useTranslation; useCanvasEdit: UseCanvasEdit; Canvas: ComponentType<Omit<ComponentProps<typeof ViewCanvas>, 'hooks'>>;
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
    catch (problem) { report(operationError({ error: problem, fallback: 'Could not save the layout.' })); }
    finally { setWorking(false); }
  };
  if (advanced) return <ViewEditor view={view} initial={edit.draft} onClose={() => showAdvanced(false)} onSave={async (draft, revision) => {
    await save(draft, revision ?? edit.revision);
  }} />;
  return <div className="difm-view-editor">
    <div className="difm-view-controls">
      <AddBlock useT={useT} add={(component) => {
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
    <Canvas bridge={bridge} view={{ ...view, ...edit.draft }} visible={false} preview fixture
      decorate={(node) => <BlockToolbar useT={useT} draft={edit.draft} node={node} choose={(next) => {
        selectAssistantObject({ id: view.id, kind: 'component', node: node.id, title: node.label ?? node.component });
        choose(next);
      }} run={modify} />} />
    {selection.dialog && <BlockSettings useT={useT} key={selection.dialog.id} draft={edit.draft} node={selection.dialog} validation={error}
      close={() => choose({ active: selection.active })} apply={modify} />}
  </div>;
}
