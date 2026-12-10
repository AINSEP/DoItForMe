import { CommandRefusal } from '@difm/commands';
import { pageList, templateUpgrade, viewPin, viewTarget, type ViewTarget } from '@difm/contracts';
import { defineCommand, jsonOutput, type Caller, type CommandRegistry } from '@difm/commands';
import type { ViewStore } from '../../adapters/views/store.ts';
import type { TemplateService } from '../../adapters/views/templates.ts';

const command = defineCommand<Caller>();

// The parity inventory reads this legacy catalog entry.
export const savedViewCommandIds = {
  list: 'view.list', templateUpgrade: 'view.templateUpgrade', undo: 'view.undo', pin: 'view.pin', inspect: 'view.inspect',
} as const;

export function registerSavedViewCommands({ registry, store, templates }: {
  registry: CommandRegistry<Caller>; store: ViewStore; templates: TemplateService;
}) {
  const revision = (target: ViewTarget, { actor }: Caller) => {
    const { view } = store.current(target);
    if (actor === 'agent' && !view.saved) throw new CommandRefusal('INPUT', 'Save this view before changing it.');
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
