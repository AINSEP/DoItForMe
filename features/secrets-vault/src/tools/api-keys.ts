import { apiKeyRequest, openKeysToolId, type ApiKeyRequest } from '@difm/contracts';
import { defineCommand, jsonOutput, type Caller, type CommandRegistry } from '@difm/commands';
import { z } from 'zod';

export function bindKeyCommands<C extends Caller>({ registry, request, open }: {
  registry: Pick<CommandRegistry<C>, 'register'>;
  request: (input: ApiKeyRequest, caller: C) => Promise<unknown>; open: () => void;
}) {
  const command = defineCommand<C>();
  registry.register(command({ output: jsonOutput, id: openKeysToolId, description: 'Open the API keys dialog for the user and return whether it opened.\nUse when: The user wants to open the API keys dialog to enter or manage credentials.\nDon\'t use when: Asking the user for one credential inside a chat — use secrets.requestCredential instead; listing saved credentials — use secrets.list instead.',
    input: z.strictObject({}), risk: 'local-reversible', apply: () => { open(); return { opened: true }; } }));
  for (const input of apiKeyRequest.options) {
    const name = input.shape.action.value;
    registry.register(command({ output: jsonOutput, id: 'keys.' + name, description: 'Manage saved API keys in the local vault for the desktop API Keys dialog and return the result of the requested action.\nUse when: Called by the desktop API Keys dialog to list, save, create a custom key, test, remove, or connect a key.\nDon\'t use when: Acting as the chat assistant — this command is UI-only; use secrets.list to read credential summaries or secrets.requestCredential to ask for a value instead.', input,
      risk: name === 'list' ? 'read' : 'secret', uiOnly: true, apply: request }));
  }
}
