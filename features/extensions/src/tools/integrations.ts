import { revisionBinding, CommandRefusal, namedReview, trashReview } from '@difm/commands';
import { mcpCredentialInput, mcpGrantInput, mcpSourceId, mcpSourceInput, redactSecrets, type McpSourceInput, type VaultActor } from '@difm/contracts';
import { z } from 'zod';
import { emptyInput, jsonOutput, command, type CommandCaller, type DesktopRegistry } from './commands.ts';
import type { ExternalMcp } from '../adapters/external-mcp.ts';

function removalReview(item: ReturnType<ExternalMcp['list']>[number] | undefined) {
  if (!item) throw new CommandRefusal('INPUT', 'This integration is unavailable.');
  if (!item.pluginManaged) return trashReview('integration', item.label);
  return { title: 'Remove this account?', confirmLabel: 'Remove', detail: `${item.label}\n\nThis disconnects the account. It cannot be restored from Trash.` };
}

const checkCopy = { title: 'Check this connection?', summary: 'Contacts or starts the server to see that it answers.', actionVerb: 'Check' };
const grantCopy = { title: 'Change what this server may do?', summary: 'Sets whether the assistant may use this server’s tool to read or change things.', actionVerb: 'Save' };
const grantNames = { read: 'Read with this tool', write: 'Change things with this tool' } as const;

const addDescription = 'Add a new user-configured external MCP server integration and connect to it.\nUse when: The user asks to add or connect an MCP server by its address or local command.\nDon\'t use when: The server is already listed (integration.list), or the request is for a bundled or catalog plugin — use plugin.list and plugin.install instead.\nArguments: label (required trimmed string, 1–80 chars), transport ("http" with url: HTTPS or loopback HTTP, up to 2048 chars without credentials/query/fragment; or "stdio" with command up to 1024 chars and args array up to 32 items). Never put a key, token or password in any argument.\nReturns: Object { id }. If the server needs a key, call secrets.requestCredential with { mcpId: id }, then integration.check.\nSide effects: Saves the server and connects to it; a stdio server runs its command on this computer. Requires owner approval in chat, showing the exact command or address.\nFails when: Throws CommandRefusal with code INPUT on invalid transport/URL/command fields or a key in an argument, CommandApprovalError if declined/cancelled, BUSY while undoing, or UNAVAILABLE if disabled.\nKeywords: add integration, register mcp server, connect external tool. Examples: "Add the MCP server at https://example.com/mcp"; "Add a local MCP server that runs npx my-server".';

const signInDescription = 'Sign in to an owner-added external MCP server in the browser, then reconnect it.\nUse when: integration.list shows an HTTP server with status "sign-in-required", or the user asks to sign in to a connector.\nDon\'t use when: The server is plugin-managed (the user signs in from Agent Plugins), uses an API key (secrets.requestCredential with { mcpId: id }), or is already ready.\nArguments: id (required integration identifier from integration.list).\nReturns: Undefined/null on success (read the new status with integration.list).\nSide effects: Opens the sign-in page in the browser, waits up to three minutes for the user, saves the grant and connects. Requires owner approval in chat.\nFails when: Throws CommandRefusal with code INPUT for a plugin, stdio or non-HTTPS server, CHANGED if it changed during approval, CommandApprovalError if declined/cancelled, or an error if the server offers no browser sign-in or the sign-in is not finished.\nKeywords: sign in connector, authorize mcp server, oauth login. Examples: "Sign in to my wiki connector"; "That server says sign-in required, connect it".';

function holdsSecret(input: McpSourceInput) {
  const text = input.transport === 'http' ? [input.label, input.url] : [input.label, input.command, ...input.args];
  const joined = text.join(' ');
  return redactSecrets({ input: joined }) !== joined;
}

function addCommand(mcp: ExternalMcp) {
  const definition = command({ output: jsonOutput, id: 'integration.add', description: addDescription,
    input: mcpSourceInput, inputSchema: { type: 'object', ...z.toJSONSchema(mcpSourceInput) }, risk: 'external',
    approvalCopy: { title: 'Add an MCP server?', summary: 'Saves this server and connects now. A local server runs the command on this computer.', actionVerb: 'Add server' },
    approvalBinding: revisionBinding('1', 'integration.add', mcpSourceInput, () => 'new'), apply: mcp.add });
  return { ...definition, prepare: (raw: unknown, caller: CommandCaller) => {
    const parsed = mcpSourceInput.safeParse(raw);
    // Refuse before the approval card: a key typed as an argument would be shown and stored in the clear.
    if (caller.actor === 'agent' && parsed.success && holdsSecret(parsed.data)) {
      throw new CommandRefusal('INPUT', 'Do not put a key in the address, command or arguments. Add the server without it, then call secrets.requestCredential with its ID.');
    }
    return definition.prepare(raw, caller);
  } };
}

export function bindIntegrationCommands({ registry, mcp, trash }: { registry: DesktopRegistry; mcp: ExternalMcp; trash: { move(collection: string, ids: readonly string[], actor: VaultActor): void } }) {
  const revision = ({ id }: { id: string }) => JSON.stringify(mcp.list().find((source) => source.id === id) ?? null);
  registry.register(command({ output: jsonOutput, id: 'integration.list', description: 'List configured external MCP integrations along with their connection status, failure reason, and advertised tools with grants.\nUse when: Inspecting configured external integrations, finding an integration id, or checking whether a server is ready, offline, or needs sign-in.\nDon\'t use when: Listing only the currently callable granted tools with full input schemas — use integration.listTools instead; calling an integration tool — use integration.call instead.\nArguments: None (empty object {}).\nReturns: Array of McpSourceView objects with id, label, transport, status, verifiedAt?, failure?, toolsStale?, pluginManaged?, and tools ([{ name, description, readEligible, grant }]); credential metadata is omitted for agent callers.\nSide effects: None (read-only).\nFails when: Throws CommandRefusal with code INPUT on unexpected arguments, or UNAVAILABLE if disabled.\nKeywords: list integrations, external mcp servers, connected tools. Examples: "Which integrations are configured right now?"; "Check if my external MCP server is online".',
    input: emptyInput, risk: 'read', apply: (_, { actor }) => actor === 'user' ? mcp.list() : mcp.list().map(({ credential: _credential, ...source }) => source) }));
  registry.register(addCommand(mcp));
  registry.register(command({ output: jsonOutput, id: 'integration.check', approvalCopy: checkCopy, description: 'Run a live connection check against a configured external MCP server and refresh its advertised tool list.\nUse when: Verifying whether an external MCP server is reachable, refreshing stale tool schemas, or re-testing after updating credentials.\nDon\'t use when: Reading cached integration status without making a network/process call — use integration.list instead; calling a remote tool — use integration.call instead.\nArguments: id (required integration identifier, 1–80 chars matching [a-zA-Z0-9_-], from integration.list).\nReturns: Undefined/null on success (read updated status with integration.list).\nSide effects: Contacts or launches the external MCP server to verify connectivity and refresh tools. Requires owner approval in chat (external risk with revision-bound consent).\nFails when: Throws CommandRefusal with code INPUT on invalid id, CHANGED if integration configuration changed during approval, CommandApprovalError if declined/cancelled, BUSY while undoing, or UNAVAILABLE if disabled.\nKeywords: test integration, check mcp connection, refresh server tools. Examples: "Test the connection to my external MCP server"; "Refresh the tools advertised by this integration".',
    input: mcpSourceId, risk: 'external', approvalBinding: revisionBinding('1', 'integration.check', mcpSourceId, revision),
    approval: ({ id }) => namedReview(checkCopy, { kind: 'Server', id, name: source({ id })?.label }), apply: mcp.check }));
  registry.register(command({ output: jsonOutput, id: 'integration.signIn', description: signInDescription,
    input: mcpSourceId, example: { id: 'Example' }, risk: 'external', approvalCopy: { title: 'Sign in to this server?', summary: 'Opens the server’s sign-in page in your browser, then reconnects.', actionVerb: 'Sign in' },
    approvalBinding: revisionBinding('1', 'integration.signIn', mcpSourceId, revision), apply: mcp.signIn }));
  registry.register(command({ output: jsonOutput, id: 'integration.grant', approvalCopy: grantCopy, description: 'Grant or revoke read or write permission on one advertised tool of an external MCP integration.\nUse when: Enabling a tool for read or write access, or revoking its permission by passing grant: null.\nDon\'t use when: Calling an already-granted tool — use integration.call instead; checking which tools are already granted — use integration.list or integration.listTools instead.\nArguments: id (required integration identifier from integration.list), tool (required advertised tool name, 1–64 chars), grant (required: "read", "write", or null to revoke).\nReturns: Undefined/null on success.\nSide effects: Persists the permission grant change on the integration tool. Requires owner approval in chat (external risk with revision-bound consent).\nFails when: Throws CommandRefusal with code INPUT on invalid id/tool/grant, CHANGED if integration state changed during approval, CommandApprovalError if declined/cancelled, BUSY while undoing, or UNAVAILABLE if disabled.\nKeywords: grant integration permission, allow mcp tool, revoke tool access. Examples: "Grant read access to this integration tool"; "Revoke write permission on that external tool".',
    input: mcpGrantInput, risk: 'external', approvalBinding: revisionBinding('1', 'integration.grant', mcpGrantInput, revision),
    approval: ({ id, tool, grant }) => namedReview(grantCopy, { kind: 'Server', id, name: source({ id })?.label, rows: [
      { label: 'Tool', value: tool }, { label: 'Permission', value: grant ? grantNames[grant] : 'Not allowed', translateValue: true }] }), apply: mcp.grant }));
  const source = ({ id }: { id: string }) => mcp.list().find((item) => item.id === id);
  registry.register(command({ output: jsonOutput, id: 'integration.remove', description: 'Move a user-configured external integration to Trash, or disconnect and remove a plugin-managed account.\nUse when: Removing an external MCP server integration or disconnecting a plugin-managed integration account.\nDon\'t use when: Revoking permission on a single tool while keeping the integration — use integration.grant with grant: null instead; uninstalling a plugin package — use plugin.remove instead.\nArguments: id (required integration identifier from integration.list).\nReturns: Undefined/null on success.\nSide effects: User-configured integrations move to Trash and disconnect; plugin-managed accounts are disconnected and removed for good. Assistant calls ask the owner for approval first.\nFails when: Throws CommandRefusal with code INPUT if id is invalid or the integration is unavailable, CHANGED if integration state changed during approval, CommandApprovalError if declined/cancelled, BUSY while undoing, or UNAVAILABLE if disabled.\nKeywords: remove integration, delete mcp server, disconnect plugin account. Examples: "Remove my custom MCP integration"; "Disconnect this plugin-managed integration".',
    input: mcpSourceId, risk: 'local-reversible', riskFor: (input, { actor }) => actor === 'agent' || source(input)?.pluginManaged ? 'destructive' : 'local-reversible',
    approval: (input) => removalReview(source(input)),
    approvalBinding: revisionBinding('1', 'integration.remove', mcpSourceId, revision),
    apply: (input, caller) => {
      const current = source(input);
      if (!current) throw new CommandRefusal('INPUT', 'This integration is unavailable.');
      if (current.pluginManaged) { mcp.remove(input); return; }
      trash.move('integration', [input.id], caller);
      mcp.disconnectServer(input);
    } }));
  registry.register(command({ output: jsonOutput, id: 'integration.credential', description: 'Attach or clear a vault credential reference on a configured external MCP integration.\nUse when: Called by the desktop Settings UI to link a saved vault secret (or clear it with null) and optional stdio envName to an integration.\nDon\'t use when: Acting as the chat assistant — this command is UI-only and secret; use integration.list to inspect integrations or secrets tools to request a credential instead.\nArguments: id (required integration identifier), credentialId (required secretId or null to detach), envName (optional stdio environment variable name).\nReturns: Undefined/null on success.\nSide effects: Updates the integration’s attached vault credential reference (secret risk).\nFails when: Throws CommandRefusal with code HUMAN_REQUIRED if called by the agent, INPUT on invalid id/credentialId/envName, BUSY while undoing, or UNAVAILABLE if disabled.\nKeywords: attach integration credential, link api key to mcp, set server secret. Examples: "Attach my saved API key to this integration"; "Detach the credential from an external MCP server".',
    input: mcpCredentialInput, risk: 'secret', uiOnly: true, apply: (input) => mcp.attachCredential(input) }));
}
