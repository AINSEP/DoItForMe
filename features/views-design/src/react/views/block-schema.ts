import { schemaProblems, type JsonSchema, type SchemaBindingPort, type SchemaDataOption, type SchemaForNode, type SchemaProblem } from '@jini-ai/canvas/settings-form';
import { z } from 'zod';
import { viewCatalog, type ViewBinding, type ViewComponent, type ViewDraft, type WidgetEntry } from '@difm/contracts';
import type { Translate } from '../types.ts';

/** A read tool the person has already granted in Connectors; a view may show what it returns. */
export type DataTool = { id: string; tool: string; label: string };
export type BlockSources = { listTools(): Promise<readonly DataTool[]>; widgets: readonly Pick<WidgetEntry, 'qualifiedId' | 'version' | 'propsSchema'>[] };
type Block = { component: ViewComponent; props: ViewDraft['params']; bindings: ViewBinding[] };

const heading = (key: string) => key.charAt(0).toUpperCase() + key.slice(1).replace(/([A-Z])/g, ' $1').toLowerCase();

type Node = { properties?: Record<string, Node>; items?: Node };

/** Names each field from its key, so a row reads "Name" and not "name". */
function titled({ properties, items, ...rest }: Node): Node {
  return { ...rest, ...(items && { items: titled(items) }),
    ...(properties && { properties: Object.fromEntries(Object.entries(properties).map(([key, value]) => [key, { title: heading(key), ...titled(value) }])) }) };
}

/** The component's own zod rules as JSON Schema, so the form and the assistant's commands read one definition. */
export function blockSchema(component: ViewComponent): JsonSchema {
  return titled(z.toJSONSchema(viewCatalog[component], { io: 'input', unrepresentable: 'any' }) as Node) as JsonSchema;
}

/** A widget's settings are described by the plugin that draws it. */
export function widgetSchemaFor({ component, props }: Pick<Block, 'component' | 'props'>, widgets: BlockSources['widgets']): SchemaForNode | undefined {
  const widget = component === 'Widget' ? widgets.find(({ qualifiedId, version }) =>
    qualifiedId === props['widget'] && version === props['version']) : undefined;
  if (!widget) return undefined;
  const config = { title: heading('config'), ...widget.propsSchema } as JsonSchema;
  return ({ path }) => path.length === 1 && path[0] === 'config' ? config : undefined;
}

type Path = readonly (string | number)[];

const text: JsonSchema = { type: 'string' };
const record = (properties: Record<string, JsonSchema>): JsonSchema => ({ type: 'object', properties });
/** Action arguments with a fixed set of keys. The other commands take a free map, which stays a JSON box.
 *  Nothing is required here, so no draft that saves today is refused. */
const actionArgs: Partial<Record<string, JsonSchema>> = {
  'link.open': record({ url: { ...text, title: 'Url' } }),
  'effect.simulate': record({ destination: { ...text, title: 'Destination' }, message: { ...text, title: 'Message' },
    response: { enum: ['acknowledged', 'lost'], title: 'Response' } }),
};

const fieldKinds: Partial<Record<string, string>> = { checkbox: 'boolean', number: 'number' };

function actionShape(props: ViewDraft['params'], path: Path) {
  if (path.length !== 2 || path[1] !== 'args') return undefined;
  const action = props[String(path[0])] as { command?: unknown } | undefined;
  return actionArgs[String(action?.command)];
}

/** A form field's default has the type of its kind. */
function defaultShape(props: ViewDraft['params'], path: Path, value: unknown): JsonSchema | undefined {
  if (path.length !== 3 || path[0] !== 'fields' || path[2] !== 'value') return undefined;
  const kind = (props['fields'] as { kind?: string }[] | undefined)?.[Number(path[1])]?.kind;
  const type = fieldKinds[kind ?? ''] ?? 'string';
  return value === undefined || typeof value === type ? { type } : undefined;
}

/** Settings whose saved rules allow several types, which the form would otherwise draw as JSON boxes.
 *  `opened` is the block as the form first showed it, so a field never changes control while it is typed in. */
export function fieldSchemaFor({ component, props, opened, widgets }: Pick<Block, 'component' | 'props'> & {
  opened: ViewDraft['params']; widgets: BlockSources['widgets'];
}): SchemaForNode {
  const widget = widgetSchemaFor({ component, props }, widgets);
  return (node) => {
    const { path, value } = node;
    const key = path.length === 1 ? `${component}.${path[0]}` : '';
    if (key === 'DateTime.value' || key === 'Collection.collection') return text;
    // A statistic that opened as words is edited as words. A number keeps the box, which also takes words.
    if (key === 'Stat.value' && typeof opened['value'] === 'string' && typeof value === 'string') return text;
    return actionShape(props, path) ?? defaultShape(props, path, value) ?? widget?.(node);
  };
}

/** A bound slot is filled when the view opens, so its typed value is not checked. */
const unbound = (problems: readonly SchemaProblem[], bindings: ViewBinding[]) =>
  problems.filter(({ path }) => !bindings.some(({ slot, source }) => source.kind !== 'literal' && slot === path[0]));

/** Rules JSON Schema cannot say, such as "a select field needs options". */
export function ruleProblems({ component, props, bindings }: Block): SchemaProblem[] {
  const issues = viewCatalog[component].safeParse(props).error?.issues ?? [];
  return unbound(issues.map(({ path, message }) => ({ path: path as (string | number)[], message })), bindings);
}

export function blockProblems(block: Block, widgets: BlockSources['widgets']): SchemaProblem[] {
  const own = schemaProblems({ schema: blockSchema(block.component), value: block.props }, { schemaFor: widgetSchemaFor(block, widgets) });
  return [...unbound(own, block.bindings), ...ruleProblems(block)];
}

const fixed = new Set(['action', 'onChange', 'Collection.collection', 'Spreadsheet.reference', 'Document.reference']);
/** Actions and editor files are not data slots, and a widget declares its binding slots apart from its settings. */
const bindable = (component: ViewComponent, slot: string) =>
  component !== 'Widget' && !fixed.has(slot) && !fixed.has(`${component}.${slot}`);

type Choice = SchemaDataOption & Pick<ViewBinding, 'source' | 'select'>;

function choices({ component, slot, params, tools, t }: { component: ViewComponent; slot: string; params: ViewDraft['params']; tools: readonly DataTool[]; t: Translate }): Choice[] {
  const settings: Choice[] = Object.entries(params).map(([name, sample]) => ({ label: t('Page setting: {name}', { name }), path: `view.params/${name}`, sample,
    source: { kind: 'query', command: 'view.params', args: {} }, select: [name] }));
  // Only a table takes rows in the shape these two return.
  const queries: Choice[] = component !== 'DataTable' || slot !== 'rows' ? [] : (['tasks.list', 'calendar.today'] as const).map((command) => ({
    label: command === 'tasks.list' ? t('My tasks') : t('Today’s calendar'), path: command, source: { kind: 'query', command, args: {} }, select: ['rows'] }));
  const connected: Choice[] = tools.map(({ id, tool, label }) => ({ label, path: `${id}/${tool}`,
    source: { kind: 'connector', target: 'external', id, tool, args: {} } }));
  return [...settings, ...queries, ...connected];
}

function sourceName({ source }: ViewBinding) {
  if (source.kind === 'connector') return `${source.id}/${source.tool}`;
  return source.kind === 'query' ? source.command : 'literal';
}

/** What a bound field says it uses, in the words the picker offered. */
function boundData(binding: ViewBinding, t: Translate) {
  const { source, select } = binding;
  if (source.kind !== 'query') return { path: sourceName(binding) };
  if (source.command === 'view.params' && select?.length === 1) return { path: sourceName(binding), label: t('Page setting: {name}', { name: String(select[0]) }) };
  if (source.command === 'tasks.list') return { path: source.command, label: t('My tasks') };
  if (source.command === 'calendar.today') return { path: source.command, label: t('Today’s calendar') };
  return { path: source.command };
}

/** The form's data picker, stored as view bindings. Nothing runs here: a connector tool is read when the view opens,
 *  through the same read grant and approval as any other view binding. */
export function dataPort({ node, component, bindings, params, listTools, t, change }: Omit<Block, 'props'> & {
  node: string; params: ViewDraft['params']; listTools: BlockSources['listTools']; t: Translate; change(bindings: ViewBinding[]): void;
}): SchemaBindingPort {
  const found = (slot: unknown) => bindings.find((binding) => binding.slot === slot);
  return {
    accepts: ({ path }) => path.length === 1 && bindable(component, String(path[0])),
    read: ({ path }) => {
      const binding = path.length === 1 ? found(path[0]) : undefined;
      return binding ? boundData(binding, t) : null;
    },
    list: async ({ path }) => choices({ component, slot: String(path[0]), params, tools: await listTools(), t }),
    write: ({ path, option }) => {
      const slot = String(path[0]);
      const others = bindings.filter((binding) => binding.slot !== slot);
      if (!option) return change(others);
      const { source, select } = option as Choice;
      change([...others, { node, slot, source, ...(select && { select }), refresh: { mode: 'onOpen' } }]);
    },
  };
}
