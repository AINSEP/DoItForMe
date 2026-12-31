import { marked } from 'marked';
import {
  bindingKey, lookupBinding, redactData, circularChart, validSlices, viewCatalog,
  type InspectViewInput, type PersistedView, type SlotState, type ViewInspection, type ViewJson, type ViewNode,
} from '@difm/contracts';
import { resolveNodeDisplay } from '../../react/views/node-display.ts';

type Access = { actor: 'user' | 'agent'; chatId?: string; timeZone?: string; signal?: AbortSignal };
type Ports = {
  read: (target: InspectViewInput, access: Access) => PersistedView;
  resolve: (input: { type: 'resolve'; id: string; revision: number; node: string; slot: string; timeZone?: string }, reader: Access['actor']) => Promise<{ value: ViewJson }>;
  redactText: (text: string) => string;
};
type Row = NonNullable<ViewInspection['components'][number]['sampleRows']>[number];

type Content = { labels?: (string | undefined)[]; rows?: Row[] };
type Props = ViewNode['props'];
type ContentReader = (props: Props, node: ViewNode) => Content;

function embeddedTitle(_props: Props, node: ViewNode) {
  return { labels: [String(node.props['title'] ?? node.label ?? node.component)] };
}

const readContent: Partial<Record<ViewNode['component'], ContentReader>> = {
  Card: (props) => {
    const { title, text } = viewCatalog.Card.parse(props);
    return { labels: [title, text] };
  },
  DataTable: (props) => {
    const { title, columns, rows } = viewCatalog.DataTable.parse(props);
    return { labels: [title, ...columns], rows: rows.map((row) => columns.map((_, index) => row[index] ?? null)) };
  },
  List: (props) => ({ rows: viewCatalog.List.parse(props).items.map((item) => [item]) }),
  Checklist: (props) => ({ rows: viewCatalog.Checklist.parse(props).items.map(({ label, checked }) => [label, checked]) }),
  Chart: (props) => {
    const { title, series, comparisonSeries, rows } = viewCatalog.Chart.parse(props);
    return { labels: [title, series, comparisonSeries], rows: rows.map(({ name, value, comparison }) =>
      comparison === undefined ? [name, value] : [name, value, comparison]) };
  },
  Collection: (props) => {
    const { title, data } = viewCatalog.Collection.parse(props);
    if (!data) return {};
    const { schema, rows } = data;
    return { labels: [title ?? schema.title, ...schema.fields.map(({ title }) => title)],
      rows: rows.map(({ values }) => schema.fields.map(({ id }) => values?.[id] ?? null)) };
  },
  Timeline: (props) => ({ rows: [...viewCatalog.Timeline.parse(props).entries].sort((a, b) => a.date.localeCompare(b.date))
    .map(({ date, label, detail }) => [date, label, detail ?? null]) }),
  Calendar: (props) => {
    const { month, entries } = viewCatalog.Calendar.parse(props);
    return { labels: [month], rows: entries.filter(({ date }) => date.startsWith(month)).sort((a, b) => a.date.localeCompare(b.date))
      .map(({ date, label }) => [date, label]) };
  },
  Form: (props) => {
    const { fields, submitLabel } = viewCatalog.Form.parse(props);
    return { labels: [...fields.map(({ label }) => label), submitLabel ?? 'Apply'] };
  },
  Stat: (props) => {
    const { label, detail } = viewCatalog.Stat.parse(props);
    return { labels: [label, detail] };
  },
  Markdown: (props) => ({ labels: marked.lexer(viewCatalog.Markdown.parse(props).text)
    .flatMap((token) => token.type === 'heading' || token.type === 'paragraph' ? [String(token['text'])] : []) }),
  Image: (props) => ({ labels: [viewCatalog.Image.parse(props).alt] }),
  Badge: (props) => ({ labels: [viewCatalog.Badge.parse(props).label] }),
  Button: (props) => ({ labels: [viewCatalog.Button.parse(props).label] }),
  DateTime: (props) => ({ labels: [viewCatalog.DateTime.parse(props).label] }),
  Diff: (props) => ({ labels: [viewCatalog.Diff.parse(props).title] }),
  McpUi: (props) => ({ labels: [viewCatalog.McpUi.parse(props).title] }),
  Document: embeddedTitle,
  Spreadsheet: embeddedTitle,
};

function sampleRows(offset: number, redactText: Ports['redactText']) {
  let remainingCells = 240;
  return (rows: Row[]) => {
    const sample: Row[] = [];
    for (const row of rows.slice(offset, offset + 5)) {
      if (row.length > remainingCells) break;
      remainingCells -= row.length;
      sample.push(row.map((cell) => typeof cell === 'string' ? redactText(cell).slice(0, 160) : cell));
    }
    return sample;
  };
}

function displayNode(node: ViewNode, display: ReturnType<typeof resolveNodeDisplay>, errors: ViewInspection['bindingErrors']) {
  errors.push(...display.errors);
  if (!display.parsed.success) {
    if (!display.errors.length) errors.push({ node: node.id, message: 'This component has invalid properties.' });
    return {};
  }
  if (node.component === 'Chart' && invalidChart(display.props)) {
    errors.push({ node: node.id, slot: 'rows', message: 'Pie and donut charts need nonnegative values and a finite, positive total.' });
    return {};
  }
  return readContent[node.component]?.(display.props, node) ?? {};
}

function summarize(view: PersistedView, slots: Record<string, SlotState>, offset: number, redactText: Ports['redactText']): ViewInspection {
  const { id, revision, spec, bindings } = view;
  const labels = new Set<string>();
  const addLabel = (text: string | undefined) => {
    if (text && labels.size < 80) labels.add(redactText(text).replace(/\s+/gu, ' ').trim().slice(0, 160));
  };
  addLabel(spec.title);
  const components: ViewInspection['components'] = [];
  const bindingErrors: ViewInspection['bindingErrors'] = [];
  const nodes = new Map(spec.nodes.map((node) => [node.id, node]));
  const sample = sampleRows(offset, redactText);
  const tabsFor = (node: ViewNode, visible: boolean) => {
    if (visible && node.component === 'Tabs') {
      node.children?.forEach((id, index) => addLabel(nodes.get(id)?.label ?? `Tab ${index + 1}`));
    }
  };
  const visit = (key: string, visible: boolean) => {
    const node = nodes.get(key);
    if (!node) return;
    const display = resolveNodeDisplay(node, bindings.filter(({ node: target }) => target === key), slots);
    const { labels, rows } = displayNode(node, display, bindingErrors);
    if (visible) labels?.forEach(addLabel);
    const summary = { node: key, component: node.component, visible };
    components.push(rows ? { ...summary, rowCount: rows.length, sampleRows: sample(rows) } : summary);
    const showsChildren = visible && display.parsed.success;
    tabsFor(node, showsChildren);
    node.children?.forEach((child, index) => visit(child, showsChildren && (node.component !== 'Tabs' || index === 0)));
  };
  visit(spec.root, true);
  return { id, revision, visibleLabels: [...labels], components, bindingErrors };
}

function invalidChart(props: ViewNode['props']) {
  const { style, rows } = viewCatalog.Chart.parse(props);
  return circularChart(style) && !validSlices(rows);
}

function bindingResult(view: PersistedView, states: Record<string, SlotState>, request: NonNullable<InspectViewInput['binding']>) {
  const { node, slot, offset = 0 } = request;
  const binding = lookupBinding(view.bindings, node, slot);
  if (!binding) throw new Error('No binding at ' + node + '.' + slot + '. Check view.get for node and slot names.');
  const value = binding.source.kind === 'literal' ? binding.source.value : states[bindingKey(binding)]?.value;
  // Failures already carry the node and slot in bindingErrors. Never substitute the component default.
  if (value === undefined) return;
  const result = JSON.stringify(redactData(value));
  const json = result.slice(offset, offset + 8000);
  const end = offset + json.length;
  return { node, slot, json, ...(end < result.length && { nextOffset: end }) };
}

export function bindViewInspection({ read, resolve, redactText }: Ports) {
  return async (target: InspectViewInput, access: Access) => {
    access.signal?.throwIfAborted();
    const view = read(target, access);
    const { id, revision, sampleOffset = 0, timeZone = access.timeZone } = target;
    const slots = await Promise.all(view.bindings.filter(({ source }) => source.kind !== 'literal').map(async (binding) => {
      const { node, slot } = binding;
      try {
        return [bindingKey(binding), await resolve({ type: 'resolve', id, revision, node, slot, timeZone }, access.actor)] as const;
      } catch (problem) {
        const error = problem instanceof Error ? problem.message : 'Could not refresh this slot.';
        return [bindingKey(binding), { error: redactText(error).slice(0, 300) }] as const;
      }
    }));
    access.signal?.throwIfAborted();
    read(target, access);
    const states = Object.fromEntries(slots);
    const result = summarize(view, states, sampleOffset, redactText);
    if (target.binding) result.binding = bindingResult(view, states, target.binding);
    return result;
  };
}
