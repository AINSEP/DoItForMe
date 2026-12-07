import { apiKeyRequest, openKeysToolId, type ApiKeyRequest } from '@difm/contracts';
import { defineCommand, jsonOutput, type Caller, type CommandRegistry } from '@difm/commands';
import { z } from 'zod';

export function bindKeyCommands<C extends Caller>({ registry, request, open }: {
  registry: Pick<CommandRegistry<C>, 'register'>;
  request: (input: ApiKeyRequest, caller: C) => Promise<unknown>; open: () => void;
}) {
  const command = defineCommand<C>();
  registry.register(command({ output: jsonOutput, id: openKeysToolId, description: 'Open the API keys dialog for the user to enter credentials.',
    input: z.strictObject({}), risk: 'local-reversible', apply: () => { open(); return { opened: true }; } }));
  for (const input of apiKeyRequest.options) {
    const name = input.shape.action.value;
    registry.register(command({ output: jsonOutput, id: 'keys.' + name, description: 'Manage API keys in the local vault.', input,
      risk: name === 'list' ? 'read' : 'secret', uiOnly: true, apply: request }));
  }
}
