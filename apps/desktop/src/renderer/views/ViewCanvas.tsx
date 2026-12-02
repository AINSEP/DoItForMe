import { displayValue } from '../i18n/numbers.ts';
import { useFormats } from '../i18n/index.ts';
import { useT } from '@jini-ai/ui';
import { useId, useState, type ReactNode } from 'react';
import { Markdown } from '@jini-ai/chat/react';
import { publicViewLink, viewCatalog, type CatalogProps } from '../../contracts/view-catalog.ts';
import type { PersistedView, ViewDraft, ViewJson, ViewNode, ViewRequest, ViewsBridge } from '../../contracts/views.ts';
import { readBridge } from '../bridge.ts';
import { NumericChart } from '../components/ChatCharts.tsx';
import { LibraryImage } from '../components/ChatDataView.tsx';
import { Calendar, DateTime, Diff, McpWidget, Timeline } from './ViewDisplay.tsx';
import { ViewForm } from './ViewForm.tsx';
import { ViewTable } from './ViewTable.tsx';
import { describeError, useLiveData } from './live-data.ts';

type Props = ViewDraft['params'];
type Action = (slot: 'action' | 'onChange', values?: Props) => void;
type Write = (slot: 'rows' | 'items', value: ViewJson) => void;
type Controls = { act: Action; write: Write; writable: (slot: 'rows' | 'items') => boolean };
type Children = { id: string; label?: string; content: ReactNode }[];

function ViewTabs({ children }: { children: Children }) {
  const { t, number } = useFormats();
  const group = useId();
  const [selected, setSelected] = useState<string>();
  const active = children.find(({ id }) => id === selected) ?? children[0];
  if (!active) return null;
  return <div className="difm-view-tabs">
    <div className="difm-view-controls" aria-label={t('View tabs')}>
      {children.map(({ id, label }, index) => <button key={id} type="button" aria-controls={group} aria-pressed={id === active.id}
        onClick={() => setSelected(id)}>{label ?? t('Tab {v1}', { v1: number(index + 1) })}</button>)}
    </div>
    <div id={group}>{active.content}</div>
  </div>;
}

function MarkdownBlock({ text }: CatalogProps<'Markdown'>) {
  return <div className="difm-view-markdown" onClickCapture={(event) => {
    const anchor = event.target instanceof Element ? event.target.closest('a') : null;
    if (!anchor) return;
    event.preventDefault();
    const url = publicViewLink.safeParse(anchor.getAttribute('href'));
    if (url.success) void readBridge({ win: window })?.chat.openPublicLink?.({ url: url.data }).catch(() => {});
  }}><Markdown>{text}</Markdown></div>;
}

function Checklist({ items, save }: Pick<CatalogProps<'Checklist'>, 'items'> & { save?: (items: CatalogProps<'Checklist'>['items']) => void }) {
  return <ul className="difm-view-checklist">{items.map(({ label, checked }, index) =>
    <li key={index}><label><input type="checkbox" checked={checked} disabled={!save}
      onChange={(event) => {
        const next = [...items];
        next[index] = { label, checked: event.currentTarget.checked };
        save?.(next);
      }} />{label}</label></li>)}</ul>;
}

function renderedChildren(children: Children) {
  return children.map(({ id, content }) => <div key={id}>{content}</div>);
}

function layout({ node, props, children }: { node: ViewNode; props: Props; children: Children }) {
  switch (node.component) {
    case 'Stack': {
      const { direction, align } = viewCatalog.Stack.parse(props);
      return <div className="difm-view-stack" data-direction={direction} data-align={align}>{renderedChildren(children)}</div>;
    }
    case 'Grid': {
      const { columns } = viewCatalog.Grid.parse(props);
      return <div className="difm-view-grid" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>{renderedChildren(children)}</div>;
    }
    case 'Tabs': return <ViewTabs>{children}</ViewTabs>;
    case 'Card': {
      const { title, text } = viewCatalog.Card.parse(props);
      return <section className="difm-view-card">{title && <h4>{title}</h4>}{text && <p>{text}</p>}{renderedChildren(children)}</section>;
    }
  }
}

function Stat({ label, value, unit, detail }: CatalogProps<'Stat'>) {
  const { locale } = useFormats();
  return <div className="difm-view-stat"><span>{label}</span>
    <strong>{typeof value === 'number' ? displayValue(value, locale, unit) : value}{typeof value === 'string' && unit && <small> {unit}</small>}</strong>
    {detail && <span>{detail}</span>}
  </div>;
}

function content(component: ViewNode['component'], props: Props) {
  switch (component) {
    case 'Markdown': return <MarkdownBlock {...viewCatalog.Markdown.parse(props)} />;
    case 'Image': return <LibraryImage {...viewCatalog.Image.parse(props)} />;
    case 'Chart': {
      const chart = viewCatalog.Chart.parse(props);
      return <>{chart.title && <h4>{chart.title}</h4>}<NumericChart {...chart} /></>;
    }
    case 'List': {
      const { items, ordered } = viewCatalog.List.parse(props);
      const Tag = ordered ? 'ol' : 'ul';
      return <Tag>{items.map((item, index) => <li key={index}>{item}</li>)}</Tag>;
    }
    case 'Stat': return <Stat {...viewCatalog.Stat.parse(props)} />;
    case 'Badge': {
      const { label, tone } = viewCatalog.Badge.parse(props);
      return <span className="difm-view-badge" data-tone={tone}>{label}</span>;
    }
  }
}

function detail(component: ViewNode['component'], props: Props) {
  switch (component) {
    case 'DateTime': return <DateTime {...viewCatalog.DateTime.parse(props)} />;
    case 'Timeline': return <Timeline {...viewCatalog.Timeline.parse(props)} />;
    case 'Calendar': return <Calendar {...viewCatalog.Calendar.parse(props)} />;
    case 'Diff': return <Diff {...viewCatalog.Diff.parse(props)} />;
    case 'McpUi': return <McpWidget {...viewCatalog.McpUi.parse(props)} />;
  }
}

function interactive(component: ViewNode['component'], props: Props, { act, write, writable }: Controls) {
  const save = (slot: 'rows' | 'items', hasAction: boolean) => {
    if (hasAction) return (value: ViewJson) => act('onChange', { [slot]: value });
    return writable(slot) ? (value: ViewJson) => write(slot, value) : undefined;
  };
  switch (component) {
    case 'Button': {
      const { label, action } = viewCatalog.Button.parse(props);
      return <button type="button" role={action.command === 'link.open' ? 'link' : undefined}
        className="difm-button" onClick={() => act('action')}>{label}</button>;
    }
    case 'Form': return <ViewForm {...viewCatalog.Form.parse(props)} submit={(values) => act('action', values)} />;
    case 'DataTable': {
      const table = viewCatalog.DataTable.parse(props);
      return <ViewTable {...table} save={table.editable ? save('rows', Boolean(table.onChange)) : undefined} />;
    }
    case 'Checklist': {
      const checklist = viewCatalog.Checklist.parse(props);
      return <Checklist {...checklist} save={save('items', Boolean(checklist.onChange))} />;
    }
  }
}

type Data = ReturnType<typeof useLiveData>['slots'];
type NodePorts = { bridge: ViewsBridge; view: PersistedView; slots: Data; nodes: Map<string, ViewNode>; report: (message: string) => void };

function bindNode({ node, view, slots, bridge, report }: NodePorts & { node: ViewNode }) {
  const { id } = node;
  const bindings = view.bindings.filter(({ node }) => node === id);
  const props = { ...node.props };
  const failures: string[] = [];
  for (const binding of bindings) {
    const state = slots[`${id}.${binding.slot}`];
    const value = binding.source.kind === 'literal' ? binding.source.value : state?.value;
    if (value !== undefined) props[binding.slot] = value;
    if (state?.error) failures.push(`${binding.slot} · ${state.error}`);
  }
  const run = <R extends ViewRequest>(request: R, message = '') => {
    report('');
    void bridge.request(request).then(() => report(message)).catch((error: unknown) => report(describeError(error, 'Could not apply the change.')));
  };
  const target = { id: view.id, revision: view.revision, node: id };
  const controls: Controls = {
    act: (slot, values) => run({ type: 'action', ...target, slot, values }, 'Action completed.'),
    write: (slot, value) => run({ type: 'writeSlot', ...target, slot, value }),
    writable: (slot) => !bindings.some((binding) => binding.slot === slot && binding.source.kind !== 'literal'),
  };
  return { props, failures, controls, hasBindings: bindings.length > 0 };
}

function CanvasNode({ id, ports }: { id: string; ports: NodePorts }) {
  const t = useT();
  const node = ports.nodes.get(id);
  if (!node) return null;
  const { props, failures, controls, hasBindings } = bindNode({ ...ports, node });
  const ready = viewCatalog[node.component].safeParse(props).success;
  const children = (node.children ?? []).map((child) => ({
    id: child, label: ports.nodes.get(child)?.label, content: <CanvasNode id={child} ports={ports} />,
  }));
  return <div className="difm-view-node">
    {ready ? layout({ node, props, children }) ?? content(node.component, props) ?? detail(node.component, props) ?? interactive(node.component, props, controls)
      : <p role="status">{hasBindings ? t('Waiting for bound data.') : t('This component has invalid properties.')}</p>}
    {failures.map((error) => <p key={error} role="status">{t(error)}</p>)}
  </div>;
}

export function ViewCanvas({ bridge, view, visible }: { bridge: ViewsBridge; view: PersistedView; visible: boolean }) {
  const t = useT();
  const { slots, hasBindings, refresh } = useLiveData({ bridge, view, visible });
  const [status, report] = useState('');
  const nodes = new Map(view.spec.nodes.map((node) => [node.id, node]));
  return <div className="difm-view-canvas">
    {hasBindings && <button type="button" className="difm-button" onClick={refresh}>
      {t('Refresh data')}
    </button>}
    <CanvasNode id={view.spec.root} ports={{ bridge, view, nodes, slots, report }} />
    {status && <p role="status">{t(status)}</p>}
  </div>;
}
