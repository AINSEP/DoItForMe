import { revisionBinding, CommandRefusal } from '@difm/commands';
import { pageList, templateUpgrade, viewPin, viewTarget, type ViewTarget } from '@difm/contracts';
import { z } from 'zod';
import { defineCommand, jsonOutput, type Caller, type CommandRegistry } from '@difm/commands';
import { viewSample, viewSamples } from '../../core/views/samples.ts';
import type { ViewStore } from '../../adapters/views/store.ts';
import type { TemplateService } from '../../adapters/views/templates.ts';

const command = defineCommand<Caller>();

// The parity inventory reads this legacy catalog entry.
export const savedViewCommandIds = {
  list: 'view.list', templateUpgrade: 'view.templateUpgrade', undo: 'view.undo', pin: 'view.pin', inspect: 'view.inspect',
} as const;

const sampleIds = viewSamples.map(({ id }) => id) as [string, ...string[]];
const sampleLoad = z.strictObject({
  sample: z.enum(sampleIds).describe('A sample ID from view.samples.list.'),
  save: z.boolean().optional().describe('Save the copy to Views straight away. Leave out to keep it as an unsaved draft in the New tab.'),
});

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
    approvalBinding: revisionBinding('1', savedViewCommandIds.templateUpgrade, templateUpgrade, revision), apply: (input, caller) => { revision(input, caller); return templates.upgrade(input); } }));
  registry.register(command({ output: jsonOutput, id: savedViewCommandIds.undo, description: 'Restore the previous revision of a saved view.',
    input: viewTarget, risk: 'local-reversible', background: true, approvalBinding: revisionBinding('1', savedViewCommandIds.undo, viewTarget, revision),
    riskFor: (_, { actor }) => actor === 'agent' ? 'destructive' : 'local-reversible', apply: store.undo }));
  registry.register(command({ output: jsonOutput, id: savedViewCommandIds.pin, description: 'Pin or unpin a saved view in the sidebar.',
    input: viewPin, risk: 'local-reversible', background: true,
    apply: (input, caller) => { revision(input, caller); return store.mark(input, input.pinned); } }));
  registry.register(command({ output: jsonOutput, id: 'view.samples.list', input: z.strictObject({}), risk: 'read', background: true,
    description: 'List the built-in sample views (Views › Samples) with their IDs, titles and what each is for.',
    apply: () => viewSamples.map(({ id, title, purpose }) => ({ id, title, purpose })) }));
  registry.register(command({ output: jsonOutput, id: 'view.samples.load', input: sampleLoad, risk: 'local-reversible', background: true,
    example: { sample: sampleIds[0] },
    description: 'Copy a sample view into the Views › New tab as an editable draft (the sample itself never changes). '
      + 'Each call makes a new copy. Open it with navigation.open { page: "views", item: <id>, tab: "new" }. '
      + 'To keep a copy you already loaded, call page.manage { action: "save", id, revision } on it; do not load the sample again. Pass save: true only to copy and save in one step.',
    apply: ({ sample, save = false }, caller) => {
      const { draft } = viewSample(sample);
      const view = store.create({ draft: structuredClone(draft), saved: save, conversationId: caller.actor === 'agent' ? caller.scope : undefined });
      return { id: view.id, revision: view.revision, title: view.spec.title, saved: view.saved, route: `#/views?tab=new&view=${view.id}` };
    } }));
}
