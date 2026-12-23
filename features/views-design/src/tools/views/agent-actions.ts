import { CommandRefusal, defineCommand, jsonOutput, type Caller, type CommandRegistry } from '@difm/commands';
import { viewAction, viewKey, jsonRecord, type ViewRequest, type ViewTarget } from '@difm/contracts';
import { z } from 'zod';
import { simulation } from '../../adapters/views/effects.ts';
import type { bindPageBundles } from '../../adapters/views/page-bundles.ts';
import type { ContributionCatalog } from '../../adapters/views/contribution-catalog.ts';
import type { ViewStore } from '../../adapters/views/store.ts';

const command = defineCommand<Caller>();

export type ExportedPage = { name: string; bytes: Uint8Array };
type Ports = {
  store: ViewStore; catalog: ContributionCatalog; bundles: ReturnType<typeof bindPageBundles>;
  saveExport: (file: ExportedPage, chatId: string) => Promise<object>;
  runAction: (input: Extract<ViewRequest, { type: 'action' }>) => Promise<unknown>;
};

const target = z.strictObject({ id: z.uuid(), revision: z.number().int().positive() });
const actionInput = target.extend({ node: viewKey, slot: z.enum(['action', 'onChange']), values: jsonRecord.optional() });

/** A draft belongs to its chat, so the assistant may not act on one from another chat. */
function assertVisible(store: ViewStore, { id }: ViewTarget, chatId: string) {
  const { view, conversationId } = store.get({ id });
  if (!view.saved && conversationId !== chatId) throw new CommandRefusal('INPUT', 'This page is unavailable in this chat.');
}

/** Actions that leave the app or need the on-page approval card stay with the user's own click. */
function assertNoApprovalNeeded(store: ViewStore, input: z.output<typeof actionInput>) {
  const node = store.current(input).view.spec.nodes.find(({ id }) => id === input.node);
  const action = viewAction.safeParse(node?.props[input.slot]);
  if (!action.success) throw new CommandRefusal('INPUT', 'This component has no configured action in that slot.');
  if (action.data.command === simulation) {
    throw new CommandRefusal('HUMAN_REQUIRED', 'This action needs the approval card on the page. Ask the user to click it.');
  }
  if (action.data.command === 'link.open') {
    throw new CommandRefusal('HUMAN_REQUIRED', 'Opening a link from a page needs the user to click it.');
  }
}

function registerRunAction(registry: CommandRegistry<Caller>, ports: Ports) {
  registry.register(command({ output: jsonOutput, id: 'page.run_action', input: actionInput, risk: 'local-reversible',
    description: 'Run the action configured on a component of a saved or current-chat page, as a click on it would.\nUse when: the user asks to press a page button or submit a page form that adds a record or changes the page filters.\nDon\'t use when: editing the layout — use page.update; writing records directly — use collection.write.\nArguments: id and revision from view.get, node (component id), slot ("action" or "onChange"), optional values (form fields).\nReturns: { complete: true }.\nSide effects: may create a collection record or change page parameters.\nFails when: the page changed or has no action there; the action opens a link or needs an approval card, which only the user can click.\nKeywords: press button, submit page form, run page action. Examples: "Press the add button on my tracker page".',
    apply: async (input, caller) => {
      await ports.catalog.ready;
      assertVisible(ports.store, input, caller.scope);
      assertNoApprovalNeeded(ports.store, input);
      return ports.runAction({ type: 'action', ...input });
    } }));
}

function registerExport(registry: CommandRegistry<Caller>, ports: Ports) {
  registry.register(command({ output: jsonOutput, id: 'page.export', input: target, risk: 'local-reversible',
    description: 'Export a custom page as a shareable .difm-page.json file into Library.\nUse when: the user wants a copy of a page to keep or share.\nDon\'t use when: exporting an Office document — use doc.export or office.export.\nArguments: id and revision from view.get or page.list.\nReturns: the Library file name, reference and link; the user can save a copy anywhere from there.\nSide effects: adds a file to Library. Page records are not included, and secrets are removed.\nFails when: the page changed or is unavailable in this chat.\nKeywords: export page, download page file, share custom page. Examples: "Export my tracker page".',
    apply: async (input, caller) => {
      await ports.catalog.ready;
      assertVisible(ports.store, input, caller.scope);
      const bundle = ports.bundles.export(input);
      const title = bundle.draft.spec.title.replace(/[^\p{L}\p{N} _-]/gu, '_');
      const bytes = new TextEncoder().encode(JSON.stringify(bundle, null, 2));
      return ports.saveExport({ name: `${title}.difm-page.json`, bytes }, caller.scope);
    } }));
}

export function registerPageAgentCommands(registry: CommandRegistry<Caller>, ports: Ports) {
  registerRunAction(registry, ports);
  registerExport(registry, ports);
  registry.register(command({ output: jsonOutput, id: 'page.plugin_pages', input: z.strictObject({}), risk: 'read',
    description: 'List the reviewed plugin pages that the Add page picker offers.\nUse when: the user asks which plugin pages can be added.\nDon\'t use when: searching page templates — use template.search; listing saved pages — use page.list.\nArguments: none.\nReturns: the eligible plugin pages.\nSide effects: none.\nFails when: the plugin catalog cannot load.\nKeywords: plugin pages, add page picker, available panels. Examples: "Which plugin pages can I add?".',
    apply: async () => { await ports.catalog.ready; return ports.catalog.panels(); } }));
}
