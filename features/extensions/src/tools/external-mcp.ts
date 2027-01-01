import { revisionBinding, CommandRefusal } from '@difm/commands';
import { ToolInputError, type ToolExecutionContext, type ToolExecutionOptions } from '@jini-ai/core';
import { buildFederatedMcpRegistrations, classifyPersonalToolCall, defaultFederationMessages, federatedToolId, type FederationDeps, type McpSessionPort, type RemoteToolResult } from '@jini-ai/mcp/federation';
import { z } from 'zod';
import { approvalRows, mcpToolInput, type ApprovalSubject, type PhoneScope } from '@difm/contracts';
import { chatRun, command, jsonOutput, type CommandCaller } from './commands.ts';
import type { ActionRouter } from '../adapters/action-modes/router.ts';
import { classifiedToolConfirmation, extensionApprovalCards, externalToolConfirmation, usesFederatedWireCard, wirePayment } from '../core/approval-cards.ts';
import { gmailResultBytes, mcpLimits } from '../core/mcp-limits.ts';
import type { ExternalMcp } from '../adapters/external-mcp.ts';
import { carriesFiles, chooseFiles, confirmFiles, fileMetadata, filesPreview, type ChosenFiles, type PluginFiles } from './plugin-files.ts';

const callInput = mcpToolInput.extend({ arguments: z.record(z.string(), z.unknown()) });
export type ExternalWriteGate = (input: { runId: string }) => boolean;
type McpToolPorts = { mcp: ExternalMcp; externalWritesAllowed?: ExternalWriteGate; credentialCall?: CredentialCall; taskRead?: TaskRead; host: ExternalToolHost;
  files?: PluginFiles;
  phoneScope?: (input: { runId: string }) => PhoneScope | undefined; backgroundScope?: ExternalWriteGate };
type Connection = NonNullable<ReturnType<ExternalMcp['lookup']>>;

type Call = Parameters<McpSessionPort['callTool']>;
type ObservedRead = {
  reserve(input: { operation: string; target: string }): string;
  finish(input: { receiptId: string; outcome: 'succeeded' | 'failed' | 'unknown' }): void;
};
type TaskRead = (input: { runId: string }) => ObservedRead | undefined;
type CredentialCall = (input: {
  call: Call[0]; source: Connection['source']; schema: unknown; readOnly: boolean;
  send(input: Call[0]): Promise<RemoteToolResult>; mcp: ExternalMcp; context: ToolExecutionContext;
  options?: ToolExecutionOptions; check(): void; checkTarget(): void;
}) => Promise<RemoteToolResult>;
type ExternalToolHost = {
  observeRisk(risk: 'read' | 'write'): void;
  callTaskExternal(input: { connection: Connection; required: Call[0]; receipt: ObservedRead; action: string }, options?: Call[1]): Promise<RemoteToolResult>;
};

function assertAdvertised({ mcp, connection, tool }: { mcp: ExternalMcp; connection: Connection; tool: string }) {
  const current = mcp.lookup({ id: connection.source.id });
  const advertised = current?.tools.find(({ name }) => name === tool);
  const original = connection.tools.find(({ name }) => name === tool);
  const shape = (entry: Connection['tools'][number]) => JSON.stringify([entry.name, entry.inputSchema, entry.annotations]);
  if (!original || !advertised || current?.session !== connection.session || shape(advertised) !== shape(original)) {
    throw new ToolInputError({ message: 'This tool is unavailable or changed. Check Connectors.' });
  }
}

function assertWriteAllowed({ connection, tool, args, externalWritesAllowed }: {
  connection: Connection; tool: string; args: Record<string, unknown>; externalWritesAllowed: () => boolean;
}) {
  const descriptor = connection.tools.find(({ name }) => name === tool);
  if (descriptor && connection.accessFor(descriptor, args) === 'write' && !externalWritesAllowed()) {
    throw new ToolInputError({ message: 'This run cannot change things in external services.' });
  }
}

function approvalPolicy({ mcp, connection, phone }: { mcp: ExternalMcp; connection: Connection; phone?: PhoneScope }): Pick<FederationDeps, 'hostConfirmation' | 'confirmCall' | 'readApprovalCards'> {
  const policy = mcp.policy(connection.source);
  return { ...policy, confirmCall: phone?.confirm ?? policy?.confirmCall, readApprovalCards: () => extensionApprovalCards,
    hostConfirmation: externalToolConfirmation };
}

type ExternalToolCall = {
  mcp: ExternalMcp; externalWritesAllowed: () => boolean; input: z.infer<typeof callInput>;
  context: ToolExecutionContext; options?: ToolExecutionOptions; credentialCall?: CredentialCall; host: ExternalToolHost; receipt?: ObservedRead; phone?: PhoneScope; background: boolean; chosen?: ChosenFiles; delegated: boolean;
};

function bindExternalSession({ mcp, input, connection, externalWritesAllowed, context, options: executionOptions, credentialCall, host, receipt, phone, chosen, risk }: ExternalToolCall & {
  connection: Connection; risk: 'read' | 'write' | null | undefined;
}): Connection['session'] {
  const { id } = input;
  const credential = mcp.credentialRef({ id });
  const { session, tools, source, accessFor } = connection;
  return { ...session, listTools: () => session.listTools(), close: (options) => session.close(options),
    callTool: (required, options) => {
      // Everything but the run's own liveness: a credential card can be answered after the run ended.
      const checkTarget = () => {
        phone?.check();
        assertAdvertised({ mcp, connection, tool: required.name });
        assertWriteAllowed({ connection, tool: required.name, args: input.arguments, externalWritesAllowed });
        if (risk === 'write' && mcp.credentialRef({ id }) !== credential) {
          throw new ToolInputError({ message: 'The integration credential changed. Review a new request.' });
        }
      };
      const check = () => {
        context.signal.throwIfAborted();
        checkTarget();
      };
      const descriptor = tools.find(({ name }) => name === required.name);
      const send = async (call: typeof required) => {
        const metadata = chosen && await fileMetadata(chosen);
        check();
        const signal = phone ? AbortSignal.any([phone.signal, context.signal]) : options?.signal;
        if (!receipt) return session.callTool({ ...call, ...metadata }, { ...options, signal });
        const action = descriptor && accessFor(descriptor, input.arguments) === 'read' ? 'Read external tool' : 'Call external tool';
        return host.callTaskExternal({ connection, required: { ...call, ...metadata }, receipt, action }, { ...options, signal });
      };
      return credentialCall ? credentialCall({ call: required, source, schema: descriptor?.inputSchema,
        readOnly: Boolean(descriptor && accessFor(descriptor, input.arguments) === 'read'), mcp, context, options: executionOptions, check, checkTarget, send }) : send(required);
    },
  };
}

function externalTarget({ mcp, input, externalWritesAllowed, host }: ExternalToolCall) {
  const { id, tool, arguments: args } = input;
  const connection = mcp.lookup({ id });
  if (!connection) throw new ToolInputError({ message: 'This MCP server is unavailable. Check Connectors.' });
  assertAdvertised({ mcp, connection, tool });
  const selected = connection.tools.find(({ name }) => name === tool);
  const risk = selected && connection.accessFor(selected, args);
  if (risk) host.observeRisk(risk);
  assertWriteAllowed({ connection, tool, args, externalWritesAllowed });
  return { connection, risk };
}

/** External tools declare no content-only fields, so a schedule grant holds every argument fixed. */
function externalSubject({ mcp, input: { id, tool, arguments: args }, chosen }: ExternalToolCall, connection: Connection): ApprovalSubject {
  const descriptor = connection.tools.find(({ name }) => name === tool);
  const risk = classifyPersonalToolCall({ toolName: tool, args, annotations: descriptor?.annotations });
  return { toolId: 'integration.call', title: 'Call an external integration', deletes: risk.confirmation === 'confirm-destructive', spends: risk.spends || risk.unreadable || wirePayment.test(tool),
    target: { server: id, tool, config: connection.source.config, arguments: args, files: chosen?.listed },
    revision: JSON.stringify([descriptor, descriptor && connection.accessFor(descriptor, args), mcp.credentialRef({ id })]),
    rows: [{ label: 'Integration', value: connection.source.config.label }, { label: 'Action', value: tool },
      ...approvalRows(args), ...(chosen?.listed ?? []).map((value) => ({ label: 'File', value }))] };
}

function withSubject(policy: ReturnType<typeof approvalPolicy>, subject: () => ApprovalSubject): ReturnType<typeof approvalPolicy> {
  const confirmCall = policy.confirmCall;
  return { ...policy, ...(confirmCall && { confirmCall: ({ context, request }) =>
    confirmCall({ context, request: Object.assign({ ...request }, { approvalSubject: subject() }) }) }) };
}

function resolveExternalTool(ports: ExternalToolCall) {
  const { mcp, input: { id, tool, arguments: args }, credentialCall, phone, background, chosen, delegated } = ports;
  const { connection, risk } = externalTarget(ports);
  const { tools, source, accessFor } = connection;
  const names = tools.map(({ name }) => name);
  const config = { ...mcpLimits, ...(source.managedStdio && source.pluginId === 'gmail' ? { maxResultBytes: gmailResultBytes } : {}), connectionId: id, label: source.config.label, allowedToolNames: names,
    writeAllowedToolNames: names,
    readOnlyRemoteNames: new Set(tools.filter((entry) => accessFor(entry, args) === 'read').map(({ name }) => name)) };
  const policy = withSubject(approvalPolicy({ mcp, connection, phone }), () => externalSubject(ports, connection));
  const { registrations } = buildFederatedMcpRegistrations({
    session: bindExternalSession({ ...ports, connection, risk, credentialCall: phone || background ? undefined : credentialCall }),
    tools, config, nativeToolIds: new Set(),
    deps: { ...(chosen ? confirmFiles(policy, { chosen, delegated }) : policy), permissionGate: ({ context }) => {
      if (context.principal.id !== 'desktop-operator') throw new ToolInputError({ message: 'This run cannot use desktop MCP tools.' });
    }, messages: defaultFederationMessages, errorCode: 'EXTERNAL_MCP_REFUSED' },
  });
  const registration = registrations.find(({ descriptor }) => descriptor.id === federatedToolId({ connectionId: id, remoteName: tool }));
  if (!registration) throw new ToolInputError({ message: 'This MCP tool could not be admitted.' });
  return registration;
}

const sessionIds = new WeakMap<object, number>();
let sessionCount = 0;

function target(mcp: ExternalMcp, { id, tool, arguments: args }: z.output<typeof callInput>) {
  const connection = mcp.catalog({ id });
  const descriptor = connection?.tools.find(({ name }) => name === tool);
  if (!connection || !descriptor) throw new ToolInputError({ message: 'This MCP tool is not advertised. Check Connectors.' });
  const access = connection.accessFor(descriptor, args);
  const { session } = connection;
  if (session && !sessionIds.has(session)) sessionIds.set(session, ++sessionCount);
  return { connection, descriptor, access, revision: JSON.stringify([session && sessionIds.get(session), access, descriptor, mcp.credentialRef({ id })]) };
}

function externalRisk(mcp: ExternalMcp) {
  return {
    riskFor: (input: z.output<typeof callInput>) => {
      const { connection, descriptor, access } = target(mcp, input);
      // Additional argument-sensitive cards belong to federation, where it can show the exact live call.
      const confirmation = classifiedToolConfirmation({ remoteName: input.tool, arguments: input.arguments, declaredAnnotations: descriptor.annotations });
      if (confirmation === 'confirm-destructive') return 'destructive' as const;
      // Jini now recognizes wire payments. Federation still owns their original, fresh per-call card.
      if ((confirmation !== 'none' && !usesFederatedWireCard(input.tool)) || carriesFiles(connection, input)) return 'external' as const;
      if (access === 'read') return 'read' as const;
      return 'local-reversible' as const;
    },
    approvalCopy: { title: 'Call an external integration', summary: 'Allow this integration to run the requested action.', actionVerb: 'Allow request' },
  };
}

function listCommand({ mcp }: McpToolPorts) {
  return command({
    id: 'integration.listTools', description: 'List advertised tools and input schemas from connected and saved external MCP integrations.\nUse when: Finding the exact server id, tool name, access ("read" or "write"), and inputSchema before calling integration.call.\nDon\'t use when: Inspecting connection setup or offline failures — use integration.list instead; calling a remote tool — use integration.call instead.\nArguments: None (empty object {}).\nReturns: Object { sources: [{ id, label, status, stale, verifiedAt?, tools: [{ name, description, inputSchema, access }] }] }.\nSide effects: None (read-only).\nFails when: Throws CommandRefusal with code INPUT on unexpected arguments, or UNAVAILABLE if disabled.\nKeywords: list integration tools, external mcp schemas, advertised remote tools. Examples: "Which external integration tools can I call right now?"; "Show the arguments for my connected MCP tools".',
    input: z.strictObject({}), inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    risk: 'read', background: true, output: jsonOutput,
    apply: () => ({ sources: mcp.list().flatMap(({ label, id }) => {
      const connection = mcp.catalog({ id });
      if (!connection?.tools.length) return [];
      const tools = connection.tools.map((tool) => ({ name: tool.name, description: tool.description,
        inputSchema: tool.inputSchema, access: connection.accessFor(tool) }));
      return [{ id, label, status: connection.status, stale: connection.status !== 'ready', verifiedAt: connection.verifiedAt, tools }];
    }) }),
  });
}

// These callers take per-action confirmation through the federated integration.
const delegatesApproval = ({ chatScope }: CommandCaller) => Boolean(chatScope?.phone || chatScope?.scheduled || chatScope?.channelMessage);

async function callIntegration({ mcp, externalWritesAllowed = () => true, taskRead, phoneScope, backgroundScope, credentialCall, host, files }: McpToolPorts,
  { input, caller, shown }: { input: z.output<typeof callInput>; caller: CommandCaller; shown?: ChosenFiles }) {
  const { context: source, options, signal, runId } = chatRun(caller);
  const context = { ...source, input };
  const receipt = taskRead?.({ runId });
  const phone = phoneScope?.({ runId });
  const background = backgroundScope?.({ runId }) === true;
  // Reconnect verifies the descriptor cached when this command determined its risk.
  await mcp.refreshTool({ id: input.id, name: input.tool, signal });
  // What the card listed is what gets compared; a delegated run lists the files on its own card.
  const chosen = shown ?? await chooseFiles({ mcp, files, input, runId });
  const registration = resolveExternalTool({ mcp, input, context, options, credentialCall, host,
    externalWritesAllowed: () => externalWritesAllowed({ runId }), receipt, phone, background, chosen, delegated: delegatesApproval(caller) });
  return registration.handler({ ...context, input: input.arguments }, options);
}

function callCommand(ports: McpToolPorts & { router?: Pick<ActionRouter, 'perform'> }) {
  const { mcp, router } = ports;
  const id = 'integration.call';
  const shown = new WeakMap<object, ChosenFiles>();
  const definition = command({
    id, description: 'Invoke one advertised tool on a connected external MCP integration.\nUse when: Executing a specific tool exposed by an external MCP server after reading its server id, tool name, and inputSchema from integration.listTools.\nDon\'t use when: Listing available tools or schemas — use integration.listTools instead; checking a connection — use integration.check instead.\nArguments: id (required server identifier from integration.listTools), tool (required remote tool name from integration.listTools), arguments (required object matching the remote tool’s inputSchema).\nReturns: Remote MCP tool result payload.\nSide effects: A tool may change external systems; a disconnected server is reconnected first. Spending money, deleting, sending, and posting or publishing require owner approval.\nFails when: Throws ToolInputError if the server is unavailable, the tool is no longer advertised or changed, this run cannot change external services, credential changed, or principal is unauthorized; CommandRefusal with code INPUT if arguments are invalid or connection or tool changed; CHANGED if approval state drifted; CommandApprovalError if declined/cancelled; EXTERNAL_MCP_REFUSED on federation refusal; BUSY while undoing; or UNAVAILABLE if disabled.\nKeywords: call integration tool, run external mcp, invoke connected service. Examples: "Call the list_issues tool on my GitHub integration"; "Run that connected MCP integration action".',
    input: callInput, inputSchema: z.toJSONSchema(callInput), output: jsonOutput, risk: 'external', background: true, ...externalRisk(mcp),
    approvalBinding: revisionBinding('1', id, callInput, (input) => target(mcp, input).revision),
    handlesApproval: delegatesApproval,
    approval: async (input, caller) => {
      const chosen = await chooseFiles({ mcp, files: ports.files, input, runId: chatRun(caller).runId });
      if (!chosen) return undefined;
      shown.set(input, chosen);
      return filesPreview(chosen);
    },
    apply: (input, caller) => {
      const call = () => callIntegration(ports, { input, caller, shown: shown.get(input) });
      if (!router) return call();
      const plugin = mcp.catalog({ id: input.id })?.source.pluginId;
      return router.perform({ mode: 'plugin', target: plugin ?? input.id, operation: id, caller }, call);
    },
  });
  return { ...definition, prepare: (input: unknown, caller: CommandCaller) => {
    const prepared = definition.prepare(input, caller);
    const request = callInput.parse(input);
    const expected = target(mcp, request).revision;
    return { ...prepared, apply: async (reviewedTargets?: Parameters<typeof prepared.apply>[0]) => {
      if (target(mcp, request).revision !== expected) throw new CommandRefusal('INPUT', 'The external connection or tool changed.');
      return prepared.apply(reviewedTargets);
    } };
  } };
}

export function buildExternalMcpTools(ports: McpToolPorts & { router?: Pick<ActionRouter, 'perform'> }) {
  return [listCommand(ports), callCommand(ports)];
}
