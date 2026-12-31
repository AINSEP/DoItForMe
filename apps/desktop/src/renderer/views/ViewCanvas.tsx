import { operationError } from '@difm/contracts';
import { followExternalAnchor, openBrowserLink } from '../external-link.ts';
import { pageEntity } from '../../features/first-call/renderer/index.ts';
import type { useFormats } from '../i18n/index.ts';
import { displayValue } from '../i18n/numbers.ts';
import { selectAssistantObject } from '../assistant-context.ts';
import { lazy, Suspense } from 'react';
import { hasBrowserBridge } from '../web/browser-bridge.ts';
import { viewArguments } from '../../contracts/view-arguments.ts';
import type { EffectReceipt } from '../../contracts/plugin-pages.ts';
import { EffectApproval } from './EffectApproval.tsx';
import { useId, useState, type ReactNode } from 'react';
import { Markdown } from '@jini-ai/chat/react';
import type { useT } from '@jini-ai/ui';
import { TabBar, TabPanel } from '../components/SectionTabs.tsx';
import { Glyph, IconButton } from '../components/ShellChrome.tsx';
import { publicViewLink, viewAction, viewCatalog, type CatalogProps } from '../../contracts/view-catalog.ts';
import type { PersistedView, ViewDraft, ViewJson, ViewNode, ViewRequest, ViewsBridge } from '../../contracts/views.ts';
import { DeckEmbed } from '../pages/slides/DeckEmbed.tsx';
import { NumericChart } from '../components/ChatCharts.tsx';
import { LibraryImage } from '../components/ChatDataView.tsx';
import { noImage } from '@difm/views-design/react';
import { Calendar, DateTime, Diff, McpWidget, Timeline } from './ViewDisplay.tsx';
import { PluginWidget } from './PluginWidget.tsx';
import { CollectionView } from './CollectionView.tsx';
import type { RecordMutation } from '../../contracts/records.ts';
import { ViewForm } from './ViewForm.tsx';
import { ViewTable } from './ViewTable.tsx';
import type { useLiveData } from './live-data.ts';
import { isTaskBinding, resolveNodeDisplay } from '../../features/page-check/contracts/index.ts';

const EmbeddedEditor = lazy(() => import('./EmbeddedEditor.tsx'));

type CanvasHooks = { useT: typeof useT; useFormats: typeof useFormats; useLiveData: typeof useLiveData };
type Props = ViewDraft['params'];
type Action = (slot: 'action' | 'onChange', values?: Props) => void;
type Write = (slot: 'rows' | 'items', value: ViewJson) => void;
type Controls = { record: (mutation: RecordMutation) => Promise<boolean>; act: Action; write: Write; writable: (slot: 'rows' | 'items') => boolean; taskRows: boolean };
function openViewLink({ props, slot, params, values, report }: {
  props: Props; slot: 'action' | 'onChange'; params: Props; values?: Props; report: (message: string) => void;
}) {
  const action = viewAction.safeParse(props[slot]).data;
  if (action?.command !== 'link.open') return false;
  try {
    openBrowserLink(publicViewLink.parse(viewArguments(action.args, params, values).url));
  } catch (error) { report(operationError({ error, fallback: 'Could not apply the action.' })); }
  return true;
}

type Children = { id: string; label?: string; content: ReactNode }[];

function ViewTabs({ children, useFormats }: { children: Children; useFormats: CanvasHooks['useFormats'] }) {
  const { t, number } = useFormats();
  const group = useId();
  const [selected, setSelected] = useState<string>();
  const active = children.find(({ id }) => id === selected) ?? children[0];
  if (!active) return null;
  return <div className="difm-view-tabs">
    <TabBar tabs={children.map(({ id, label }, index) => ({
      id, label: label ?? t('Tab {number}', { number: number(index + 1) }), icon: <Glyph name="layout-line" />,
    }))} active={active.id} select={setSelected} group={group} label={t('View tabs')} />
    <TabPanel group={group} active={active.id}>{active.content}</TabPanel>
  </div>;
}

function MarkdownBlock({ text }: CatalogProps<'Markdown'>) {
  return <div className="difm-view-markdown" onClick={(event) => followExternalAnchor(event)} onAuxClick={(event) => followExternalAnchor(event)}>
    <Markdown>{text}</Markdown>
  </div>;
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

function layout({ node, props, children, hooks }: { node: ViewNode; props: Props; children: Children; hooks: CanvasHooks }) {
  switch (node.component) {
    case 'Stack': {
      const { direction, align } = viewCatalog.Stack.parse(props);
      return <div className="difm-view-stack" data-direction={direction} data-align={align}>{renderedChildren(children)}</div>;
    }
    case 'Grid': {
      const { columns } = viewCatalog.Grid.parse(props);
      return <div className="difm-view-grid" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>{renderedChildren(children)}</div>;
    }
    case 'Tabs': return <ViewTabs useFormats={hooks.useFormats}>{children}</ViewTabs>;
    case 'Card': {
      const { title, text } = viewCatalog.Card.parse(props);
      return <section className="difm-view-card">{title && <h4>{title}</h4>}{text && <p>{text}</p>}{renderedChildren(children)}</section>;
    }
  }
}

function Stat({ label, value, unit, detail, useFormats }: CatalogProps<'Stat'> & { useFormats: CanvasHooks['useFormats'] }) {
  const { locale } = useFormats();
  return <div className="difm-view-stat"><span>{label}</span>
    <strong>{typeof value === 'number' ? displayValue(value, locale, unit) : value}{typeof value === 'string' && unit && <small> {unit}</small>}</strong>
    {detail && <span>{detail}</span>}
  </div>;
}

function NoImage({ useT }: Pick<CanvasHooks, 'useT'>) {
  return <p>{useT()('No image chosen yet.')}</p>;
}

function content(component: ViewNode['component'], props: Props, hooks: CanvasHooks) {
  switch (component) {
    case 'SlideDeck': return <DeckEmbed {...viewCatalog.SlideDeck.parse(props)} />;
    case 'Markdown': return <MarkdownBlock {...viewCatalog.Markdown.parse(props)} />;
    case 'Image': return props['reference'] === noImage ? <NoImage useT={hooks.useT} /> : <LibraryImage {...viewCatalog.Image.parse(props)} />;
    case 'Chart': {
      return <NumericChart {...viewCatalog.Chart.parse(props)} />;
    }
    case 'List': {
      const { items, ordered } = viewCatalog.List.parse(props);
      const Tag = ordered ? 'ol' : 'ul';
      return <Tag>{items.map((item, index) => <li key={index}>{item}</li>)}</Tag>;
    }
    case 'Stat': return <Stat {...viewCatalog.Stat.parse(props)} useFormats={hooks.useFormats} />;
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

function interactive(component: ViewNode['component'], props: Props, { act, write, writable, record, taskRows }: Controls) {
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
    case 'Collection': return <CollectionView {...viewCatalog.Collection.parse(props)} write={record} />;
    case 'Form': return <ViewForm {...viewCatalog.Form.parse(props)} submit={(values) => act('action', values)} />;
    case 'DataTable': {
      const table = viewCatalog.DataTable.parse(props);
      return <ViewTable {...table} taskRows={taskRows} save={table.editable ? save('rows', Boolean(table.onChange)) : undefined} />;
    }
    case 'Checklist': {
      const checklist = viewCatalog.Checklist.parse(props);
      return <Checklist {...checklist} save={save('items', Boolean(checklist.onChange))} />;
    }
  }
}

type Data = ReturnType<typeof useLiveData>['slots'];
type NodePorts = { hooks: CanvasHooks; decorate?: (node: ViewNode) => ReactNode; context: 'chat' | 'page'; preview: boolean; fixture: boolean; bridge: ViewsBridge; view: PersistedView; slots: Data; nodes: Map<string, ViewNode>; report: (message: string) => void; approve: (receipt: EffectReceipt) => void };

function bindNode({ node, view, slots, bridge, report, preview, approve }: NodePorts & { node: ViewNode }) {
  const { id } = node;
  const bindings = view.bindings.filter(({ node }) => node === id);
  const { props, errors, parsed } = resolveNodeDisplay(node, bindings, slots);
  const run = <R extends ViewRequest>(request: R, message = '') => {
    if (preview) { report('Change simulated in preview.'); return; }
    report('');
    void bridge.request(request).then(() => report(message)).catch((error: unknown) => report(operationError({ error, fallback: 'Could not apply the change.' })));
  };
  const target = { id: view.id, revision: view.revision, node: id };
  const controls: Controls = {
    record: async (mutation) => {
      if (preview) { report('Change simulated in preview.'); return true; }
      await bridge.request({ type: 'recordWrite', ...target, mutation });
      report('Record updated.');
      return true;
    },
    act: (slot, values) => {
      if (preview) { report('Action simulated in preview.'); return; }
      report('');
      if (hasBrowserBridge(window) && openViewLink({ props: node.props, slot, params: view.params, values, report })) return;
      void bridge.request({ type: 'action', ...target, slot, values }).then((result) => {
        if ('approval' in result) approve(result.approval);
        else report('Action completed.');
      }).catch((error) => report(operationError({ error, fallback: 'Could not apply the action.' })));
    },
    write: (slot, value) => run({ type: 'writeSlot', ...target, slot, value }),
    writable: (slot) => !bindings.some((binding) => binding.slot === slot && binding.source.kind !== 'literal'),
    taskRows: bindings.some((binding) => binding.slot === 'rows' && isTaskBinding(binding)),
  };
  return { props, errors, ready: parsed.success, controls, hasBindings: bindings.length > 0 };
}

const isFixtureResource = (ports: NodePorts, node: ViewNode) => ports.fixture && ['Image', 'McpUi'].includes(node.component);

function CanvasNode({ id, ports }: { id: string; ports: NodePorts }) {
  const t = ports.hooks.useT();
  const node = ports.nodes.get(id);
  if (!node) return null;
  const block = node.component === 'Spreadsheet' || node.component === 'Document' ? <EmbeddedBlock node={node} ports={ports} />
    : <CanvasBlock node={node} ports={ports} />;
  return <>{ports.decorate?.(node)}{block}</>;
}

function CanvasBlock({ node, ports }: { node: ViewNode; ports: NodePorts }) {
  const t = ports.hooks.useT();
  if (node.component === 'Widget') return <WidgetNode node={node} ports={ports} />;
  if (isFixtureResource(ports, node)) return <div className="difm-view-card">{node.component} {t('resource')}</div>;
  const { props, errors, ready, controls, hasBindings } = bindNode({ ...ports, node });
  const children = (node.children ?? []).map((child) => ({
    id: child, label: ports.nodes.get(child)?.label, content: <CanvasNode id={child} ports={ports} />,
  }));
  const select = () => {
    const title = String(props['title'] ?? node.label ?? node.component).slice(0, 160) || node.component;
    const reference = props['reference'];
    if (node.component === 'Image' && typeof reference === 'string' && reference !== noImage && /^LIB:[a-f0-9-]{36}$/u.test(reference)) {
      selectAssistantObject({ kind: 'media', id: reference.slice(4), title });
    } else selectAssistantObject({ kind: 'component', id: ports.view.id, node: node.id, title });
  };
  return <div className="difm-view-node" onPointerDown={(event) => {
    if (!ports.preview && ports.context === 'page' && event.target instanceof Element
      && event.target.closest('.difm-view-node, .difm-embedded-editor') === event.currentTarget) select();
  }}>
    {ready ? layout({ node, props, children, hooks: ports.hooks }) ?? content(node.component, props, ports.hooks) ?? detail(node.component, props) ?? interactive(node.component, props, controls)
      : errors.length === 0 && <p role="status">{hasBindings ? t('Waiting for bound data.') : t('This component has invalid properties.')}</p>}
    {errors.map(({ slot, message }) => <p key={slot} role="status">{slot} · {t(message)}</p>)}
  </div>;
}

function EmbeddedBlock({ node, ports }: { node: ViewNode; ports: NodePorts }) {
  const t = ports.hooks.useT();
  const title = String(node.props['title'] ?? node.label ?? node.component);
  if (ports.fixture) return <div className="difm-view-card">{title} · {node.component}</div>;
  const id = ports.view.id;
  return <Suspense fallback={<p role="status">{t('Opening')} {title}…</p>}><EmbeddedEditor
    key={JSON.stringify([id, node.id, node.component, node.props['reference']])} bridge={ports.bridge} id={id} node={node.id} title={title} readOnly={ports.preview} />
  </Suspense>;
}

function WidgetNode({ node, ports }: { node: ViewNode; ports: NodePorts }) {
  const t = ports.hooks.useT();
  if (ports.fixture) return <div className="difm-view-card">{t('Widget ·')} {String(node.props['widget'])}</div>;
  const { props, errors } = resolveNodeDisplay(node, ports.view.bindings.filter((binding) => binding.node === node.id), ports.slots);
  const { id, revision } = ports.view;
  return <><PluginWidget node={node} bridge={ports.bridge} target={{ id, revision, node: node.id, context: ports.context }}
    bindings={props} preview={ports.preview} report={ports.report} />
    {errors.map(({ slot, message }) => <p key={slot} role="status">{slot} · {t(message)}</p>)}</>;
}

export function ViewCanvas({ bridge, view, visible, context = 'page', preview = false, fixture = false, decorate, hooks }: {
  hooks: CanvasHooks; bridge: ViewsBridge; view: PersistedView; visible: boolean; context?: 'chat' | 'page'; preview?: boolean; fixture?: boolean; decorate?: (node: ViewNode) => ReactNode;
}) {
  const t = hooks.useT();
  const { slots, hasBindings, refresh } = hooks.useLiveData({ bridge, view, visible: visible && !fixture });
  const [status, report] = useState('');
  const [approval, approve] = useState<EffectReceipt>();
  const nodes = new Map(view.spec.nodes.map((node) => [node.id, node]));
  return <div className="difm-view-canvas" {...pageEntity({ kind: 'view', id: view.id, revision: view.revision, title: view.spec.title }, context === 'page')}>
    {hasBindings && !fixture && <IconButton icon="refresh-line" label={t('Refresh data')} onClick={refresh} />}
    <CanvasNode id={view.spec.root} ports={{ bridge, view, nodes, slots, report, context, preview, fixture, decorate, approve, hooks }} />
    {status && <p role="status">{t(status)}</p>}
    {approval && <EffectApproval bridge={bridge} initial={approval} finish={() => approve(undefined)} />}
  </div>;
}
