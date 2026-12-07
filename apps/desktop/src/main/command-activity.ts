import { AsyncLocalStorage } from 'node:async_hooks';
import type { ToolDescriptor, ToolRegistration } from '@jini-ai/core';
import type { AssistantBridgeAppPort } from '@jini-ai/daemon/host';
import type { ActivityRow } from '../contracts/activity.ts';
import { redactData } from '../contracts/redaction.ts';
import { resolveCommandId } from './commands/mcp.ts';
import type { DesktopRegistry } from './commands/service.ts';
import { isBrowserTool, type ToolActivity } from './tool-activity.ts';

type Auth = Extract<ReturnType<Parameters<AssistantBridgeAppPort['prepare']>[0]['authenticate']>, { allowed: true }>['caller'];
const executePath = '/api/delegated-tool-calls';
export const commandBodyLimit = 64 * 1024;
export const gapListDescriptor = { id: 'tool_gaps_list', readOnly: true } as const;

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? value as Record<string, unknown> : {};
}

async function readCall(request: Request) {
  const reader = request.clone().body?.getReader();
  if (!reader) return {};
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return object(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      size += value.byteLength;
      if (size > commandBodyLimit) return {};
      chunks.push(value);
    }
  } catch { return {}; }
  finally { void reader.cancel().catch(() => {}); }
}

function envelopeCommand(id: string, args: Record<string, unknown>) {
  if (['invoke', 'find', 'get'].includes(id) && typeof args.command === 'string') return resolveCommandId(args.command);
}

function isBrowserCommand(command: string, candidate: unknown): candidate is string {
  return typeof candidate === 'string' && isBrowserTool(candidate)
    && ['integration.call', 'plugin.callRead', 'call_external_mcp_tool', 'invoke_plugin_tool'].includes(command);
}

function commandSource({ id, browser }: { id: string; browser: boolean }) {
  return browser || id.startsWith('tab.') || id === 'logins.fill' ? 'browser' as const : 'command' as const;
}

async function commandInput(request: Request) {
  const call = await readCall(request);
  const id = typeof call.toolId === 'string' ? call.toolId.trim() || '(invalid command)' : '(invalid command)';
  const args = object(call.input);
  const command = envelopeCommand(id, args);
  const input = command === undefined ? call.input : args.input;
  const target = object(input);
  const candidate = target.tool ?? target.toolName;
  const targetId = command ?? id;
  const browser = isBrowserCommand(targetId, candidate);
  return { id, command, tool: browser ? candidate : targetId, source: commandSource({ id: targetId, browser }), input: targetId === 'logins.fill' ? undefined : input };
}

const toolStatuses = [
  ['human_action_required', 'denied'], ['unknown', 'unknown'], ['timed-out', 'timed-out'], ['cancelled', 'cancelled'], ['partial_failure', 'partial-failure'],
  ['closed', 'denied'], ['declined', 'denied'], ['denied', 'denied'], ['not_sent', 'denied'], ['rate_limited', 'failed'], ['failed', 'failed'], ['error', 'failed'],
] as const;

function resultOutcome(result: Record<string, unknown>, read = false): ActivityRow['outcome'] | undefined {
  const output = object(result.output);
  // A successful read can describe a failed run or a declined review. Those are data, not tool outcomes.
  const nested = object(output.data);
  const statuses = [result.status, result.outcome];
  if (!read) statuses.push(output.status, output.outcome, nested.status, nested.outcome);
  return toolStatuses.find(([status]) => statuses.includes(status))?.[1] ?? (result.isError || (!read && output.isError) ? 'failed' : undefined);
}

function responseOutcome(response: Response, body: Record<string, unknown>, approval?: ActivityRow['approval'], read?: boolean): ActivityRow['outcome'] {
  const error = object(body.error);
  if (error.code === 'UNKNOWN_TOOL') return 'unknown-tool';
  if ([401, 403].includes(response.status) || approval === 'declined') return 'denied';
  if ([400, 413, 422].includes(response.status)) return 'invalid';
  if (['expired', 'abandoned'].includes(approval ?? '') || response.status >= 500) return 'unknown';
  return resultOutcome(object(body.result), read) ?? (response.ok ? 'completed' : 'failed');
}

function safeObservation(work: () => void) {
  try { work(); }
  catch { console.error('[difm] Could not record assistant activity.'); }
}

function isJson(response: Response) {
  return response.headers.get('content-type')?.includes('application/json');
}

function safeResponse(response: Response, body: Record<string, unknown>) {
  if (!isJson(response)) return response;
  const safe = response.ok ? { ...body, result: redactData(body.result) } : redactData(body);
  const headers = new Headers(response.headers);
  headers.delete('content-length');
  return Response.json(safe, { status: response.status, headers });
}

type LoginAttempt = { site: string; username: string; needsApproval: boolean };

type ApprovalInterruption = 'cancelled' | 'timed-out';

type CurrentCommand = {
  approvalInterruption?: ApprovalInterruption;
  id?: string; login?: (target: LoginAttempt) => void; updateRisk?: (risk: ActivityRow['risk']) => void; tool: string; read?: boolean; approval?: ActivityRow['approval']; outcome?: ActivityRow['outcome'];
};
const active = new AsyncLocalStorage<CurrentCommand>();

/** Jini may stop the call before the approval promise reports its final decision. */
export function noteApprovalInterruption(status: unknown) {
  const current = active.getStore();
  if (current?.approval === 'pending' && (status === 'cancelled' || status === 'timed-out')) {
    current.approvalInterruption = status;
  }
}
export function auditLoginTarget(target: LoginAttempt) {
  active.getStore()?.login?.(target);
}

export function observeExternalRisk(risk: 'read' | 'write') {
  active.getStore()?.updateRisk?.(risk);
}

type CommandRequest = { request: Request; caller: Auth; handle: () => Promise<Response> };

function reportApproval({ activity, current, approval }: { activity: ToolActivity; current: CurrentCommand; approval: ActivityRow['approval'] }) {
  current.approval = approval;
  const { id } = current;
  if (id) safeObservation(() => activity.approval(id, approval));
}

function observeUndo(current: CurrentCommand, output: unknown) {
  const { undone, skipped } = object(output);
  const changed = Array.isArray(undone) && undone.length > 0;
  if (!changed) current.updateRisk?.('read');
  if (Array.isArray(skipped) && skipped.length) current.outcome = changed ? 'partial-failure' : 'failed';
}

function wrapRegistration({ registration, activity }: { registration: ToolRegistration; activity: ToolActivity }): ToolRegistration {
  const { descriptor, handler } = registration;
  return { ...registration, handler: async (context, options) => {
    const current = active.getStore();
    if (!current || current.tool !== descriptor.id) return handler(context, options);
    const output = await handler(context, { ...options, onApprovalStateChange: (state, optional) => {
      options?.onApprovalStateChange?.(state, optional);
      reportApproval({ activity, current, approval: state.pending ? 'pending' : state.decision ?? 'unknown' });
    } });
    current.outcome = resultOutcome({ output });
    if (descriptor.id === 'undo') observeUndo(current, output);
    return output;
  } };
}

function observeResult(data: { content: string; isError?: boolean; outcome?: 'unknown' }) {
  const current = active.getStore();
  if (!current) return;
  if (data.outcome === 'unknown') current.outcome = 'unknown';
  if (!data.isError) return;
  const terminal = new Map<string, ActivityRow['outcome']>([
    ['Tool execution timed out.', 'timed-out'], ['Tool execution cancelled.', 'cancelled'],
    ['Tool execution denied by policy.', 'denied'], ['Tool execution denied during confirmation.', 'denied'],
  ]);
  const outcome = terminal.get(data.content);
  noteApprovalInterruption(outcome);
  current.outcome ??= outcome ?? 'failed';
}

async function readResponse(response: Response) {
  return isJson(response) ? object(await response.json()) : {};
}

function settledOutcome({ response, body, current, aborted }: {
  response: Response; body: Record<string, unknown>; current: CurrentCommand; aborted: boolean;
}) {
  const outcome = responseOutcome(response, body, current.approval, current.read);
  if (current.outcome && (outcome === 'completed' || outcome === 'unknown')) return current.outcome;
  return aborted && !current.outcome ? 'unknown' : outcome;
}

function bindAttemptObservers({ current, activity, tool }: { current: CurrentCommand; activity: ToolActivity; tool: string }) {
  const { id } = current;
  if (!id) return;
  current.updateRisk = (risk) => safeObservation(() => activity.risk(id, risk));
  if (tool === 'logins.fill') current.login = (target) => {
    safeObservation(() => activity.login(id, target));
    if (!target.needsApproval) reportApproval({ activity, current, approval: 'not-required' });
  };
}

function stoppedApprovalDecision({ approval, approvalInterruption }: CurrentCommand) {
  if (approval === 'pending') {
    if (approvalInterruption === 'timed-out') return 'expired';
    if (approvalInterruption === 'cancelled') return 'abandoned';
  }
  return approval;
}

// A stopped approval can reach the boundary as Jini's generic cancellation fault.
function approvalStoppedResponse(response: Response, body: Record<string, unknown>, current: CurrentCommand) {
  if (response.status !== 500 || object(body.error).code !== 'INTERNAL_ERROR') return;
  const decision = stoppedApprovalDecision(current);
  if (decision !== 'declined' && decision !== 'expired' && decision !== 'abandoned') return;
  const message = decision === 'declined' ? 'Approval was declined.' : decision === 'expired' ? 'Approval expired.' : 'Approval was cancelled.';
  return { decision, outcome: decision === 'declined' ? 'denied' as const : 'cancelled' as const,
    response: Response.json({ error: { code: 'CONFLICT', message: message + ' The action was not started.' } }, { status: 409 }) };
}

/** Observe the authenticated Jini request before its validation and policy gates run. */
export function bindCommandActivity({ activity, registry, agentForRun }: { activity: ToolActivity; registry: DesktopRegistry; agentForRun: (runId: string) => string }) {
  const descriptors = new Map<string, ToolDescriptor>([[gapListDescriptor.id, gapListDescriptor]]);
  const wrap = (registrations: readonly ToolRegistration[]) => registrations.map((registration) => {
    descriptors.set(registration.descriptor.id, registration.descriptor);
    return wrapRegistration({ activity, registration });
  });
  async function execute({ request, caller, handle }: CommandRequest) {
    const call = await commandInput(request);
    const { runId, principalId } = caller;
    const started = performance.now();
    const command = call.command === undefined ? undefined : registry.describe(call.command);
    const current: CurrentCommand = { tool: call.id, read: command?.risk === 'read' };
    const risk = command && ({
      read: 'read', 'local-reversible': 'write', bulk: 'write', external: 'write', destructive: 'destructive', secret: 'credential',
    }[command.risk] as ActivityRow['risk']);
    safeObservation(() => {
      current.id = activity.begin({ runId, principal: principalId, agent: agentForRun(runId),
        tool: call.tool, source: call.source, input: call.input, descriptor: call.command === undefined ? descriptors.get(call.id) : undefined });
      if (risk) activity.risk(current.id, risk);
      if (command) activity.approval(current.id, ['external', 'destructive', 'secret', 'bulk'].includes(command.risk) ? 'required' : 'not-required');
    });
    bindAttemptObservers({ current, activity, tool: call.tool });
    const { id } = current;
    let outcome: ActivityRow['outcome'] = 'unknown';
    try {
      const response = await active.run(current, handle);
      const body = await readResponse(response);
      outcome = settledOutcome({ response, body, current, aborted: request.signal.aborted });
      if (call.command !== undefined && !command && outcome !== 'denied') outcome = 'unknown-tool';
      if (object(body.error).message === 'this operation was denied during confirmation') {
        reportApproval({ activity, current, approval: 'declined' });
      }
      const stopped = approvalStoppedResponse(response, body, current);
      if (stopped) {
        if (current.approval !== stopped.decision) reportApproval({ activity, current, approval: stopped.decision });
        outcome = stopped.outcome;
        return stopped.response;
      }
      return safeResponse(response, body);
    } finally {
      if (id) safeObservation(() => activity.finish(id, outcome, performance.now() - started));
    }
  }
  async function dispatch(input: CommandRequest) {
    if (new URL(input.request.url).pathname === executePath && input.request.method === 'POST') return execute(input);
    const response = await input.handle();
    return response.ok ? response : safeResponse(response, await readResponse(response));
  }
  return { wrap, dispatch, observeResult };
}

export type CommandActivity = ReturnType<typeof bindCommandActivity>;
