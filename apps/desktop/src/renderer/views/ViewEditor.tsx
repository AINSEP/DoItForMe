import { useState, type FormEvent } from 'react';
import { useT } from '@jini-ai/ui';
import { DialogForm, WorkspaceDialog } from '../components/WorkspaceDialog.tsx';
import { z } from 'zod';
import { componentName, viewCatalog, type ViewComponent } from '../../contracts/view-catalog.ts';
import { checkViewDraft, draftOf, type PersistedView, type ViewDraft } from '../../contracts/views.ts';
import { readBridge } from '../bridge.ts';
import { useDeckList } from '../pages/slides/live-decks.ts';
import { describeError } from './live-data.ts';

const blank: ViewDraft = { spec: { title: 'Untitled view', root: 'root', nodes: [{ id: 'root', component: 'Stack', props: {} }] },
  bindings: [], params: {} };

export function defaultProps(component: ViewComponent): ViewDraft['params'] {
  const action = { command: 'view.setParams', args: {} };
  const day = new Date().toISOString().slice(0, 10);
  switch (component) {
    case 'Grid': return { columns: 2 };
    case 'Stat': return { label: 'Total', value: 0 };
    case 'Markdown': return { text: 'Enter Markdown here.' };
    case 'Image': return { reference: 'LIB:REPLACE_WITH_LIBRARY_ID', alt: 'Image description' };
    case 'DataTable': return { columns: ['Name', 'Value'], rows: [['Example', 1]], editable: true };
    case 'Chart': return { style: 'line', rows: [{ name: 'Example', value: 1 }] };
    case 'Button': return { label: 'Apply', action };
    default: return otherDefaults(component, day);
  }
}

function otherDefaults(component: ViewComponent, day: string): ViewDraft['params'] {
  switch (component) {
    case 'Collection': return { collection: '00000000-0000-4000-8000-000000000000' };
    case 'List': return { items: ['First item'] };
    case 'Checklist': return { items: [{ label: 'First item', checked: false }] };
    case 'Form': return { fields: [{ name: 'text', label: 'Text', kind: 'text' }],
      action: { command: 'view.setParams', args: { text: { $value: 'text' } } } };

    case 'Badge': return { label: 'Label' };
    case 'Diff': return { before: 'Before', after: 'After' };
    case 'Widget': return { widget: 'plugin/widget', version: '1.0.0', config: {} };
    case 'McpUi': return { title: 'Widget', resource: { uri: 'ui://example/widget', mimeType: 'text/html', text: '<p>Widget content</p>' } };
    default: return dateDefaults(component, day);
  }
}

function dateDefaults(component: ViewComponent, day: string): ViewDraft['params'] {
  switch (component) {
    case 'DateTime': return { value: day };
    case 'Timeline': return { entries: [{ date: day, label: 'Event' }] };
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

function DeckPicker({ deckId, select, list }: { deckId: string; select: (id: string) => void; list: ReturnType<typeof useDeckList> }) {
  return <label>Slide deck <select value={deckId} onChange={(event) => select(event.currentTarget.value)}>
    <option value="">{list.value?.length ? 'Choose a deck' : 'No decks available'}</option>
    {list.value?.map(({ id, title }) => <option key={id} value={id}>{title}</option>)}
  </select>{list.error && <span role="alert">{list.error}</span>}</label>;
}

function ComponentPicker({ add }: { add: (component: ViewComponent, props: ViewDraft['params']) => void }) {
  const [component, select] = useState<ViewComponent>('Markdown');
  const [deckId, setDeckId] = useState('');
  const slides = component === 'SlideDeck';
  const decks = useDeckList(slides ? readBridge({ win: window })?.decks : undefined);
  return <div className="difm-view-component-picker">
    <label>Component <select value={component} onChange={(event) => select(componentName.parse(event.currentTarget.value))}>
      {componentName.options.map((name) => <option key={name}>{name}</option>)}
    </select></label>
    {slides && <DeckPicker deckId={deckId} select={setDeckId} list={decks} />}
    <button type="button" className="difm-button" disabled={slides && !deckId}
      onClick={() => add(component, slides ? { deckId } : defaultProps(component))}>Add component</button>
    <details><summary>{component} schema</summary><pre>{JSON.stringify(z.toJSONSchema(viewCatalog[component]), null, 2)}</pre></details>
  </div>;
}

export function ViewEditor({ view, initial, onClose, onSave }: {
  view?: PersistedView; initial?: ViewDraft; onClose: () => void; onSave: (draft: ViewDraft, revision?: number) => Promise<void>;
}) {
  const t = useT();
  const [original, setOriginal] = useState(view?.revision);
  const [source, setSource] = useState(() => JSON.stringify(initial ?? (view ? draftOf(view) : blank), null, 2));
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const stale = original !== view?.revision;
  const add = (component: ViewComponent, props: ViewDraft['params']) => {
    try { setSource(appendComponent(source, component, props)); setStatus(''); }
    catch (error) { setStatus(describeError(error, 'Fix the view JSON before adding a component.')); }
  };
  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy || stale) return;
    setStatus('');
    setBusy(true);
    try { await onSave(checkViewDraft(JSON.parse(source)), original); }
    catch (error) { setStatus(describeError(error, 'Could not save the view.')); }
    finally { setBusy(false); }
  };
  return <WorkspaceDialog title={t(view ? 'Edit view' : 'New view')} size="large" pending={busy} onClose={onClose}>
    <DialogForm onSubmit={(event) => void save(event)} actions={<>
      <button type="button" className="difm-button" disabled={busy} onClick={onClose}>{t('Cancel')}</button>
      <button type="submit" className="difm-button is-primary" disabled={busy || stale}>{t(view ? 'Save edits' : 'Create view')}</button>
    </>}>
      <fieldset className="difm-view-editor" disabled={busy}>
        {stale && view && <p role="status">A newer revision is available. <button type="button" className="difm-button" onClick={() => {
          setSource(JSON.stringify(draftOf(view), null, 2)); setOriginal(view.revision); setStatus('');
        }}>Load latest and discard draft</button></p>}
        <ComponentPicker add={add} />
        <label htmlFor="difm-view-source">{t('View JSON')}</label>
        <textarea id="difm-view-source" spellCheck={false} rows={18} value={source} onChange={(event) => setSource(event.currentTarget.value)} />
      </fieldset>
      {status && <p role="alert">{status}</p>}
    </DialogForm>
  </WorkspaceDialog>;
}
