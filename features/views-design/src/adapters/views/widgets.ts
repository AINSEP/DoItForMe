import { z } from 'zod';
import { viewCatalog, viewKey } from '@difm/contracts';
import { matchesData } from '@difm/contracts';
import type { ViewDraft, ViewRequest, WidgetMount } from '@difm/contracts';
import { viewArguments } from '@difm/contracts';
import { setViewParams } from '../../core/views/params.ts';
import { type ContributionCatalog } from './contribution-catalog.ts';
import { activeWidget } from '../../core/views/active-widget.ts';
import { createWidgetMounts, widgetDocument } from './widget-frame.ts';
import type { ViewStore } from './store.ts';

type MountRequest = Extract<ViewRequest, { type: 'widgetMount' }>;
type EventRequest = Extract<ViewRequest, { type: 'widgetEvent' }>;

function widgetProperties(catalog: ContributionCatalog, node: ViewDraft['spec']['nodes'][number]) {
  const config = viewCatalog.Widget.parse(node.props);
  return { config, entry: catalog.widget(config.widget, config.version) };
}

export function validateWidgets(catalog: ContributionCatalog, draft: ViewDraft) {
  for (const node of draft.spec.nodes.filter(({ component }) => component === 'Widget')) {
    const { config, entry } = widgetProperties(catalog, node);
    // Keep the placement repairable if its exact widget version is missing.
    if (!entry) continue;
    if (!matchesData(entry.propsSchema, config.config)) throw new Error(`Invalid widget properties at ${node.id}.`);
    validateBindings(draft.bindings, node.id, entry.bindingSlots);
    validateWidgetEvents(config.events, entry.events);
  }
}

function validateBindings(bindings: ViewDraft['bindings'], node: string, slots: WidgetMount['bindingSlots']) {
  for (const binding of bindings.filter((binding) => binding.node === node)) {
    const schema = slots[binding.slot];
    const { source } = binding;
    if (!schema || (source.kind === 'literal' && !matchesData(schema, source.value))) {
      throw new Error(`Invalid widget binding ${node}.${binding.slot}.`);
    }
  }
}

function validateWidgetEvents(actions: z.output<typeof viewCatalog.Widget>['events'],
  events: NonNullable<ReturnType<ContributionCatalog['widget']>>['events']) {
  for (const [name, action] of Object.entries(actions ?? {})) {
    if (!events[name]?.commands.some(({ id, version, scope }) => id === action.command && version === '1.0.0' && scope === 'local-write')) {
      throw new Error(`The widget does not declare ${name} for ${action.command}.`);
    }
  }
}

function requireWidget(catalog: ContributionCatalog, store: ViewStore, input: MountRequest | EventRequest) {
  const { view } = store.current(input);
  const node = view.spec.nodes.find(({ id }) => id === input.node);
  if (node?.component !== 'Widget') throw new Error('This widget slot is unavailable.');
  const { config, entry } = widgetProperties(catalog, node);
  if (!entry || !activeWidget(entry) || entry.runtime.kind !== 'sandbox' || !entry.contexts.includes(input.context)) {
    throw new Error('Enable or reinstall the required widget version in Add-ons, or replace the slot in the page editor.');
  }
  if (!matchesData(entry.propsSchema, config.config)) throw new Error('The widget configuration needs repair.');
  return { view, entry, config, runtime: entry.runtime };
}

function widgetEvent(catalog: ContributionCatalog, store: ViewStore, mounts: ReturnType<typeof createWidgetMounts<MountRequest>>, input: EventRequest) {
  const { target, digest } = mounts.get(input.token);
  if (!(['id', 'revision', 'node', 'context'] as const).every((key) => target[key] === input[key])) {
    throw new Error('This widget event belongs to a different mount.');
  }
  const { view, entry, config, runtime } = requireWidget(catalog, store, input);
  const event = entry.events[input.event];
  const action = config.events?.[input.event];
  if (digest !== runtime.sha256 || !event || !action || !matchesData(event.payload, input.payload)) {
    throw new Error('This widget event is unavailable.');
  }
  if (!event.commands.some(({ id, version, scope }) => id === action.command && version === '1.0.0' && scope === 'local-write')) {
    throw new Error('This widget command is unavailable.');
  }
  const values = z.record(viewKey, z.json()).parse(input.payload);
  setViewParams(store, view, viewArguments(action.args, view.params, values));
  return { complete: true as const };
}

export function bindWidgets(catalog: ContributionCatalog, store: ViewStore) {
  const mounts = createWidgetMounts();
  return {
    mount: (input: MountRequest): WidgetMount => {
      const { entry, runtime } = requireWidget(catalog, store, input);
      const { title, propsSchema, bindingSlots, events } = entry;
      return { title, token: mounts.add(input, runtime.sha256), propsSchema, bindingSlots, events };
    },
    frame: async (token: string) => {
      const { target, digest } = mounts.get(token);
      const { entry, runtime } = requireWidget(catalog, store, target);
      const resource = await catalog.resource(catalog.packageOf(entry.pluginId), runtime.entry);
      if (mounts.get(token).digest !== resource.digest || requireWidget(catalog, store, target).runtime.sha256 !== digest) {
        throw new Error('The widget package changed.');
      }
      return widgetDocument(token, resource.content);
    },
    release: mounts.release,
    event: (input: EventRequest) => widgetEvent(catalog, store, mounts, input),
    binding: (node: ViewDraft['spec']['nodes'][number], slot: string) => {
      const { entry } = widgetProperties(catalog, node);
      const schema = entry?.bindingSlots[slot];
      if (!entry || !activeWidget(entry) || !schema) throw new Error('This widget binding is unavailable.');
      return (value: unknown) => matchesData(schema, value);
    },
  };
}
