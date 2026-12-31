import { defineCommand, type Caller, type CommandRegistry } from '@difm/commands';
import { inspectViewInput, inspectViewOutput, type InspectViewInput, type PersistedView } from '@difm/contracts';
import { bindViewInspection } from '@difm/views-design/tools';

type InspectionCaller = Caller & { timeZone?: string; chatScope?: { libraryChatId?: string } };

export function registerViewInspection<C extends InspectionCaller>({ registry, ready, get, current, resolve, redactText }: {
  registry: Pick<CommandRegistry<C>, 'register'>;
  ready: Promise<unknown>;
  get: (input: { id: string }) => { view: PersistedView; conversationId: string | null };
  current: (target: InspectViewInput) => { view: PersistedView };
  resolve: Parameters<typeof bindViewInspection>[0]['resolve'];
  redactText: Parameters<typeof bindViewInspection>[0]['redactText'];
}) {
  const inspect = bindViewInspection({ resolve, redactText, read: (target, { actor, chatId }) => {
    const { view, conversationId } = get(target);
    if (actor === 'agent' && (!chatId || (!view.saved && conversationId !== chatId))) throw new Error('This page is unavailable in this chat.');
    return current(target).view;
  } });
  const command = defineCommand<C>();
  registry.register(command({ id: 'view.inspect', risk: 'read', input: inspectViewInput, output: inspectViewOutput,
    description: 'Inspect a saved or current custom view revision by resolving its read bindings and reporting labels, row counts, sample rows, and binding errors.\nUse when: checking what data a view currently renders or diagnosing node and slot binding errors on a view revision.\nDon\'t use when: navigating to display the view on screen — use navigation.open instead; or editing/saving view layout or bindings — use view editing commands instead.\nArguments: id and revision from view.get. Optionally pass binding { node, slot, offset? } to read a resolved value as redacted JSON, continuing with binding.nextOffset.\nReturns: inspectViewOutput containing resolved default canvas labels, row counts, sample rows (redacted), and any node or slot errors.\nSide effects: None; read-only.\nFails when: Agent caller lacks chat scope or the unsaved view belongs to another chat (Error), input fails validation (INPUT), or command is unavailable (UNAVAILABLE).\nKeywords: inspect view, check page bindings, preview view data. Examples: "Inspect this view to see what rows its bindings return"; "Check if any slots on this page have binding errors."',
    apply: async (input, { actor, chatScope, timeZone, signal }) => {
      await ready;
      return inspect(input, { actor, chatId: chatScope?.libraryChatId, timeZone, signal });
    } }));
}
