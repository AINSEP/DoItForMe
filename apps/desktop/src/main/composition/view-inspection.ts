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
    description: 'Resolve read bindings on a current page revision and report the default canvas labels, row counts, sample rows and node or slot errors.',
    apply: async (input, { actor, chatScope, timeZone, signal }) => {
      await ready;
      return inspect(input, { actor, chatId: chatScope?.libraryChatId, timeZone, signal });
    } }));
}
