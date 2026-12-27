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
      return binding ? { path: sourceName(binding) } : null;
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
