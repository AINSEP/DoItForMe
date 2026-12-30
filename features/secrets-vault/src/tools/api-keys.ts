import { apiKeyRequest, openKeysToolId, type ApiKeyInventory, type ApiKeyRequest, type ApiKeyRow } from '@difm/contracts';
import { CommandRefusal, defineCommand, jsonOutput, type Caller, type CommandRegistry } from '@difm/commands';
import { z } from 'zod';

/** Allowlist only: a row also carries credential ids, saved field names and the key's last four characters. */
function publicRow({ id, group, label, plugin, mode, status }: ApiKeyRow) {
  return { id, group, label, ...(plugin && { plugin: plugin.name, pluginEnabled: plugin.enabled }), mode, status };
}

/** A refusal already carries words written for the chat; every other cause gets this one. */
function statusRefusal(error: unknown) {
  return error instanceof CommandRefusal ? error
    : new CommandRefusal('UNAVAILABLE', 'Could not read API key status. Open the API Keys dialog with ui.open_keys.');
}

export function bindKeyCommands<C extends Caller>({ registry, request, open }: {
  registry: Pick<CommandRegistry<C>, 'register'>;
  request: (input: ApiKeyRequest, caller: C) => Promise<unknown>; open: () => void;
}) {
  const command = defineCommand<C>();
  registry.register(command({ output: jsonOutput, id: openKeysToolId, description: 'Open the desktop API Keys dialog for the user and return confirmation that it opened.\nUse when: The user wants to view or manage API keys, connect a browser OAuth integration, or enter credentials in the API Keys dialog.\nDon\'t use when: Asking the user to enter one API key or token inside chat — use secrets.requestCredential instead; listing saved credential summaries — use secrets.list instead; saving a website password — use logins.save instead.\nArguments: None (empty object {}).\nReturns: Object { opened: true }.\nSide effects: Opens the API Keys dialog in the desktop UI. Does not read, modify, or expose any secret values.\nFails when: Throws CommandRefusal with code INPUT on unexpected fields, BUSY while undoing, or UNAVAILABLE if disabled.\nKeywords: open api keys dialog, manage api keys, connect oauth key, credentials modal. Examples: "Open the API keys settings"; "Show me where I can manage my API keys and OAuth connections".',
    input: z.strictObject({}), risk: 'local-reversible', apply: () => { open(); return { opened: true }; } }));
  registry.register(command({ output: jsonOutput, id: 'keys.status', risk: 'read', input: z.strictObject({}),
    description: 'List API key slots for AI providers, plugins and custom keys, each with its status (saved, missing, connected, invalid meaning rejected, noKey or unavailable). Never returns a key value or any part of one.\nUse when: The user asks which API keys or providers are set up, missing or rejected.\nDon\'t use when: Entering, changing, testing or removing a key — use ui.open_keys so the user does it; finding a saved credential\'s id and revision — use secrets.list instead.\nArguments: None (empty object {}).\nReturns: Object { keys: [{ id, group, label, plugin?, pluginEnabled?, mode, status }] }.\nSide effects: None (read-only).\nFails when: Throws CommandRefusal with code UNAVAILABLE if the key list cannot be read.\nKeywords: api key status, which providers have keys, missing key, rejected key. Examples: "Which API keys do I have saved?"; "Is my OpenAI key missing or rejected?".',
    apply: async (_input, caller) => {
      // The cause is dropped on purpose: a vault or provider error must not carry key material to the chat or logs.
      const inventory = await request({ action: 'list' }, caller).catch((error: unknown) => {
        throw statusRefusal(error);
      }) as ApiKeyInventory;
      return { keys: inventory.rows.map(publicRow) };
    } }));
  for (const input of apiKeyRequest.options) {
    const name = input.shape.action.value;
    registry.register(command({ output: jsonOutput, id: 'keys.' + name, description: 'Run an API Keys dialog vault action (list, save, custom, test, remove, or connect) and return the action result.\nUse when: Called by the desktop API Keys UI to list rows and targets, save or rotate a key, create a custom key, test a saved key, remove a key or connection, or start an OAuth or channel connection.\nDon\'t use when: Acting as the chat assistant — this command is UI-only; use secrets.list to inspect saved credentials, secrets.requestCredential to ask the user for a key in chat, or ui.open_keys to open the dialog instead.\nArguments: Object with action matching the command suffix ("list", "save", "custom", "test", "remove", or "connect") plus that action\'s required fields (target, value, fields, current, label, redactInChat, worksFor, id, expectedRevision per apiKeyRequest).\nReturns: ApiKeyInventory ({ rows, targets }) for list, ApiKeyCheck ("connected", "invalid", or "unavailable") for test, or undefined for save, custom, remove, and connect.\nSide effects: Read-only for list; tests probe the provider endpoint; save, custom, remove, and connect modify vault credentials, MCP or plugin attachments, or OAuth and channel connections.\nFails when: Throws CommandRefusal with code HUMAN_REQUIRED if called by the agent, INPUT on invalid arguments, BUSY while undoing non-read actions, or UNAVAILABLE if disabled; throws Error if the target is unavailable, a required plugin is disabled, the credential revision changed, required fields or worksFor targets are invalid, or the connection does not support the requested action.\nKeywords: api keys dialog, manage vault keys, test api key, connect oauth. Examples: "List provider and plugin keys in the API Keys dialog"; "Save or remove a key from the API Keys dialog".', input,
      risk: name === 'list' ? 'read' : 'secret', uiOnly: true, apply: request }));
  }
}
