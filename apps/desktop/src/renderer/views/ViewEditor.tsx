import type { Translate } from '../i18n/index.ts';
import { useT } from '@jini-ai/ui';
import { useState, type FormEvent } from 'react';
import { z } from 'zod';
import { componentName, viewCatalog, type ViewComponent } from '../../contracts/view-catalog.ts';
import { checkViewDraft, draftOf, type PersistedView, type ViewDraft } from '../../contracts/views.ts';
import { describeError } from './live-data.ts';

function blank(t: Translate): ViewDraft {
  return { spec: { title: t('Untitled view'), root: 'root', nodes: [{ id: 'root', component: 'Stack', props: {} }] },
    bindings: [], params: {} };
}

function defaultProps(component: ViewComponent, t: Translate): ViewDraft['params'] {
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
    case 'List': return { items: [t('First item')] };
    case 'Checklist': return { items: [{ label: t('First item'), checked: false }] };
    case 'Form': return { fields: [{ name: 'text', label: t('Text'), kind: 'text' }],
      action: { command: 'view.setParams', args: { text: { $value: 'text' } } } };
    case 'DateTime': return { value: day };
    case 'Timeline': return { entries: [{ date: day, label: t('Event') }] };
    case 'Calendar': return { month: day.slice(0, 7), entries: [] };
    case 'Badge': return { label: t('Label') };
    case 'Diff': return { before: t('Before'), after: t('After') };
    case 'McpUi': return { title: t('Widget'), resource: { uri: 'ui://example/widget', mimeType: 'text/html', text: '<p>' + t('Widget content') + '</p>' } };
    default: return {};
  }
}

function appendComponent(source: string, component: ViewComponent, t: Translate) {
  const draft = structuredClone(JSON.parse(source)) as ViewDraft;
  const { nodes, root } = draft.spec;
  const used = new Set(nodes.map(({ id }) => id));
  const unique = (prefix: string) => {
    let index = 1;
    while (used.has(`${prefix}-${index}`)) index++;
    return `${prefix}-${index}`;
  };
  const node = { id: unique(component), component, props: defaultProps(component, t) };
  const parent = nodes.find(({ id }) => id === root);
  if (parent?.component === 'Stack') parent.children = [...parent.children ?? [], node.id];
  else {
    draft.spec.root = unique('stack');
    nodes.push({ id: draft.spec.root, component: 'Stack', props: {}, children: [root, node.id] });
  }
  nodes.push(node);
  return JSON.stringify(draft, null, 2);
}

const componentLabels: Record<ViewComponent, string> = {
  Stack: 'Stack', Grid: 'Grid', Tabs: 'Tabs', Card: 'Card', Stat: 'Statistic', Markdown: 'Markdown',
  Image: 'Image', DataTable: 'Data table', Chart: 'Chart', Button: 'Button', List: 'List',
  Checklist: 'Checklist', Form: 'Form', DateTime: 'Date and time', Timeline: 'Timeline',
  Calendar: 'Calendar', Badge: 'Badge', Diff: 'Text comparison', McpUi: 'MCP widget',
};

function ComponentPicker({ add }: { add: (component: ViewComponent) => void }) {
  const t = useT();
  const [component, select] = useState<ViewComponent>('Markdown');
  return <div className="difm-view-component-picker">
    <label>{t('Component')}{' '}<select value={component} onChange={(event) => select(componentName.parse(event.currentTarget.value))}>
      {componentName.options.map((name) => <option key={name} value={name}>{t(componentLabels[name])}</option>)}
    </select></label>
    <button type="button" className="difm-button" onClick={() => add(component)}>{t('Add component')}</button>
    <details><summary>{t('{component} schema', { component: t(componentLabels[component]) })}</summary><pre>{JSON.stringify(z.toJSONSchema(viewCatalog[component]), null, 2)}</pre></details>
  </div>;
}

export function ViewEditor({ view, onClose, onSave }: {
  view?: PersistedView; onClose: () => void; onSave: (draft: ViewDraft, revision?: number) => Promise<void>;
}) {
  const t = useT();
  const [original, setOriginal] = useState(view?.revision);
  const [source, setSource] = useState(() => JSON.stringify(view ? draftOf(view) : blank(t), null, 2));
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const stale = original !== view?.revision;
  const add = (component: ViewComponent) => {
    try { setSource(appendComponent(source, component, t)); setStatus(''); }
    catch (error) { setStatus(describeError(error, 'Fix the view JSON before adding a component.')); }
  };
  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setStatus('');
    setBusy(true);
    try { await onSave(checkViewDraft(JSON.parse(source)), original); }
    catch (error) { setStatus(describeError(error, 'Could not save the view.')); }
    finally { setBusy(false); }
  };
  return <form className="difm-view-editor" onSubmit={(event) => void save(event)}>
    {stale && view && <p role="status">{t('A newer revision is available.')}{' '}<button type="button" onClick={() => {
      setSource(JSON.stringify(draftOf(view), null, 2)); setOriginal(view.revision); setStatus('');
    }}>{t('Load latest and discard draft')}</button></p>}
    <ComponentPicker add={add} />
    <label htmlFor="difm-view-source">{t('View JSON')}</label>
    <textarea id="difm-view-source" spellCheck={false} rows={18} value={source} onChange={(event) => setSource(event.currentTarget.value)} />
    {status && <p role="alert">{t(status)}</p>}
    <div className="difm-view-controls">
      <button type="submit" className="difm-button" disabled={busy || stale}>{view ? t('Save edits') : t('Create view')}</button>
      <button type="button" className="difm-button" onClick={onClose}>{t('Cancel')}</button>
    </div>
  </form>;
}
