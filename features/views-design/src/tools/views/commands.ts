import { revisionBinding, CommandRefusal } from '@difm/commands';
import { pageList, redactSecrets, templateUpgrade, viewPin, viewTarget, type ViewTarget } from '@difm/contracts';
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
  const title = (input: string) => redactSecrets({ input });
  const upgradeCard = async (input: z.output<typeof templateUpgrade>) => {
    const { view } = store.current(input);
    const { version, conflicts } = await templates.upgrade({ ...input, apply: false });
    return { title: 'Update view template', confirmLabel: 'Update view', detail: title(view.spec.title), rows: [
      { label: 'Version', value: `${view.template?.version} → ${version}` },
      ...(conflicts.length ? [{ label: 'Conflicts', value: conflicts.join('\n') }] : []),
    ] };
  };
  const undoCard = (input: ViewTarget) => {
    const { view } = store.current(input);
    const previous = store.get(input).history.at(-1);
    if (!previous) throw new CommandRefusal('INPUT', 'There are no edits to undo.');
    return { title: 'Undo view edit', confirmLabel: 'Undo', detail: title(view.spec.title), rows: [
      { label: 'Goes back to', value: `${title(previous.draft.spec.title)} (the version before revision ${view.revision})` },
    ] };
  };
  registry.register(command({ output: jsonOutput, id: savedViewCommandIds.list, description: 'List saved workspace views with IDs, titles, revisions, pin state, and sources.\nUse when: Discovering saved views or trashed views (including in background runs without an active chat) to get IDs and revisions for view.pin, view.undo, view.templateUpgrade, or view.delete.\nDon\'t use when: Listing built-in sample views — use view.samples.list instead; reading a single view\'s full spec in chat — use view.get instead.\nArguments: Optional trashed (boolean; omit or false for live saved views, true for trashed views).\nReturns: Array of ViewSummary objects with id, title, revision, pinned, pinOrder, source, and trashed.\nSide effects: None (read-only).\nFails when: Throws CommandRefusal with code INPUT on invalid arguments, or UNAVAILABLE if disabled.\nKeywords: list saved views, custom views, trashed views. Examples: "List all my saved views"; "Show which custom views are pinned".',
    input: pageList, risk: 'read', background: true, apply: store.list }));
  registry.register(command({ output: jsonOutput, id: savedViewCommandIds.templateUpgrade, input: templateUpgrade, risk: 'local-reversible', background: true,
    description: 'Preview or apply a template version upgrade on a saved template-based view.\nUse when: Checking whether a template-installed view has a newer template version (apply: false) or applying that upgrade using the previewed digest (apply: true).\nDon\'t use when: Installing a brand-new template — use template.install instead; making normal edits to a view — use page.update or view.update instead.\nArguments: Required id (UUID from view.list), revision (positive integer), and apply (boolean; false to preview, true to apply), plus optional keepEdits (boolean) and digest (64-char SHA-256 from preview when apply is true).\nReturns: TemplateUpgrade object with version, optional digest, conflicts (string array), optional merged draft, and applied PersistedView when applied.\nSide effects: None when apply is false; when apply is true, prompts for confirmation (agent calls are destructive) and updates the saved view to the merged draft at the next revision.\nFails when: Throws CommandRefusal with code INPUT if the view is unsaved or arguments are invalid; CHANGED if view changed during approval; CommandApprovalError if declined/cancelled; Error if view has no template provenance, digest mismatches, or plugin is disabled; StaleInverseError on stale revision; BUSY while undoing; UNAVAILABLE if disabled.\nKeywords: upgrade view template, update template page, check template update. Examples: "Check if my budget template has an update"; "Apply the latest template update to my tracker view".',
    riskFor: ({ apply }, { actor }) => !apply ? 'read' : actor === 'agent' ? 'destructive' : 'local-reversible',
    approvalBinding: revisionBinding('1', savedViewCommandIds.templateUpgrade, templateUpgrade, revision),
    approval: upgradeCard, apply: (input, caller) => { revision(input, caller); return templates.upgrade(input); } }));
  registry.register(command({ output: jsonOutput, id: savedViewCommandIds.undo, description: 'Restore the previous revision of a saved view.\nUse when: Rolling back the latest edit on a saved view by its UUID and current revision (including in background runs).\nDon\'t use when: Undoing an edit on an unsaved chat page draft — use page.undo instead; undoing a pin reorder — use page.manage with action "undo_move" instead.\nArguments: Required id (UUID from view.list) and revision (positive integer matching current revision).\nReturns: Restored PersistedView with updated revision, spec, bindings, params, and metadata.\nSide effects: Prompts for owner confirmation when called by an agent (destructive risk), pops the latest history entry, and writes the restored revision. Does not undo pin-order moves.\nFails when: Throws CommandRefusal with code INPUT if the view is unsaved (for agents) or arguments are invalid; CHANGED if view changed during approval; CommandApprovalError if declined/cancelled; Error if no edits exist to undo; StaleInverseError on stale revision; BUSY while undoing; UNAVAILABLE if disabled.\nKeywords: undo saved view, revert view edit, restore previous view. Examples: "Revert the last change on my saved dashboard"; "Roll back my custom view to before that edit".',
    input: viewTarget, risk: 'local-reversible', background: true, approvalBinding: revisionBinding('1', savedViewCommandIds.undo, viewTarget, revision), approval: undoCard,
    riskFor: (_, { actor }) => actor === 'agent' ? 'destructive' : 'local-reversible', apply: store.undo }));
  registry.register(command({ output: jsonOutput, id: savedViewCommandIds.pin, description: 'Pin or unpin a saved view in the sidebar.\nUse when: Toggling the sidebar pin state of an already-saved view by its UUID and current revision.\nDon\'t use when: Saving and pinning an unsaved draft from chat — use page.pin instead; reordering pinned views — use page.manage with action "move" instead.\nArguments: Required id (UUID from view.list), revision (positive integer), and pinned (boolean; true to pin, false to unpin).\nReturns: Updated PersistedView with id, revision, pinned, pinOrder, and view definition.\nSide effects: Updates pinned status (and pinOrder when newly pinned) and increments revision if changed. Does not alter layout or content.\nFails when: Throws CommandRefusal with code INPUT if an agent targets an unsaved view or arguments are invalid; StaleInverseError if revision is stale; BUSY while undoing; UNAVAILABLE if disabled.\nKeywords: pin saved view, unpin sidebar view, toggle view pin. Examples: "Pin my saved sales view to the sidebar"; "Unpin the weekly tracker view".',
    input: viewPin, risk: 'local-reversible', background: true,
    apply: (input, caller) => { revision(input, caller); return store.mark(input, input.pinned); } }));
  registry.register(command({ output: jsonOutput, id: 'view.samples.list', input: z.strictObject({}), risk: 'read', background: true,
    description: 'List the built-in sample views available under Views > Samples.\nUse when: Discovering built-in example views and getting a sample ID before calling view.samples.load.\nDon\'t use when: Listing the user\'s saved custom views — use view.list or page.list instead; searching plugin templates — use template.search instead.\nArguments: None (empty object {}).\nReturns: Array of built-in sample summaries, each with id, title, and purpose.\nSide effects: None (read-only).\nFails when: Throws CommandRefusal with code INPUT if extra fields are supplied, or UNAVAILABLE if disabled.\nKeywords: sample views, example pages, starter dashboards. Examples: "What sample views are built in?"; "Show me example dashboards I can try".',
    apply: () => viewSamples.map(({ id, title, purpose }) => ({ id, title, purpose })) }));
  registry.register(command({ output: jsonOutput, id: 'view.samples.load', input: sampleLoad, risk: 'local-reversible', background: true,
    example: { sample: sampleIds[0] },
    description: 'Copy a built-in sample view into Views > New as an editable draft (or saved view).\nUse when: Creating a fresh editable copy of a built-in sample from view.samples.list; open the returned id with navigation.open { page: "views", item: <id>, tab: "new" }.\nDon\'t use when: Saving an already-loaded sample copy — use page.manage { action: "save", id, revision } instead; listing available samples — use view.samples.list instead; installing a plugin template — use template.install instead.\nArguments: Required sample (sample ID from view.samples.list) and optional save (boolean; defaults to false to create an unsaved draft, true to save immediately).\nReturns: Object with id, revision, title, saved (boolean), and route (#/views?tab=new&view=<id>).\nSide effects: Creates a new view copy in the local store on every call. Does not modify the built-in sample itself or open the page automatically.\nFails when: Throws CommandRefusal with code INPUT if sample ID is unknown or arguments are invalid; BUSY while undoing; UNAVAILABLE if disabled.\nKeywords: load sample view, copy starter page, try example view. Examples: "Load the starter project tracker sample view"; "Create a copy of that sample dashboard and save it".',
    apply: ({ sample, save = false }, caller) => {
      const { draft } = viewSample(sample);
      const view = store.create({ draft: structuredClone(draft), saved: save, conversationId: caller.actor === 'agent' ? caller.scope : undefined });
      return { id: view.id, revision: view.revision, title: view.spec.title, saved: view.saved, route: `#/views?tab=new&view=${view.id}` };
    } }));
}
