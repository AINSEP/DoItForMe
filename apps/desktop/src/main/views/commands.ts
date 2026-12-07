import { z } from 'zod';
import { viewKey } from '../../contracts/view-catalog.ts';
import { draftOf, pageList, templateUpgrade, viewPin, viewTarget, type PersistedView, type ViewTarget } from '../../contracts/views.ts';
import { jsonOutput, command } from '../commands/actions.ts';
import type { CommandCaller, DesktopRegistry } from '../commands/service.ts';
import type { ViewStore } from './store.ts';
import type { TemplateService } from './templates.ts';

export const savedViewCommandIds = {
  list: 'view.list', templateUpgrade: 'view.templateUpgrade', undo: 'view.undo', pin: 'view.pin', inspect: 'view.inspect',
} as const;

export function registerSavedViewCommands({ registry, store, templates }: {
  registry: DesktopRegistry; store: ViewStore; templates: TemplateService;
}) {
  const revision = (target: ViewTarget, { actor }: CommandCaller) => {
    const { view } = store.current(target);
    if (actor === 'agent' && !view.saved) throw new Error('Save this view before changing it.');
    return String(view.revision);
  };
  registry.register(command({ output: jsonOutput, id: savedViewCommandIds.list, description: 'List saved views with their IDs, titles, revisions, pin state and sources.',
    input: pageList, risk: 'read', background: true, apply: store.list }));
  registry.register(command({ output: jsonOutput, id: savedViewCommandIds.templateUpgrade, input: templateUpgrade, risk: 'local-reversible', background: true,
    description: 'Preview or apply a template upgrade to a saved view. Preview with apply false, then use the returned digest to apply.',
    riskFor: ({ apply }, { actor }) => !apply ? 'read' : actor === 'agent' ? 'destructive' : 'local-reversible',
    revision, apply: (input, caller) => { revision(input, caller); return templates.upgrade(input); } }));
  registry.register(command({ output: jsonOutput, id: savedViewCommandIds.undo, description: 'Restore the previous revision of a saved view.',
    input: viewTarget, risk: 'local-reversible', background: true, revision,
    riskFor: (_, { actor }) => actor === 'agent' ? 'destructive' : 'local-reversible', apply: store.undo }));
  registry.register(command({ output: jsonOutput, id: savedViewCommandIds.pin, description: 'Pin or unpin a saved view in the sidebar.',
    input: viewPin, risk: 'local-reversible', background: true,
    apply: (input, caller) => { revision(input, caller); return store.mark(input, input.pinned); } }));
}

export function setViewParams(store: ViewStore, view: PersistedView, args: unknown) {
  const changes = z.record(viewKey, z.json()).parse(args);
  return store.edit(view, { ...draftOf(view), params: { ...view.params, ...changes } });
}
