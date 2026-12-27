import type { ToolAttemptEvent } from '@jini-ai/core/contracts/site/daemon-tool-audit';
import { AsyncLocalStorage } from 'node:async_hooks';
import type { ToolDescriptor, ToolRegistration } from '@jini-ai/core';
import type { AssistantBridgeAppPort } from '@jini-ai/daemon/host';
import type { ActivityRow } from '@difm/contracts';
import { redactData } from '@difm/contracts';
import type { Caller, CommandInfo, CommandRegistry } from '@difm/commands';
import type { AdminFailure } from '../core/index.ts';
import { isBrowserTool, type ToolActivity } from './tool-activity.ts';

type Auth = Extract<ReturnType<Parameters<AssistantBridgeAppPort['prepare']>[0]['authenticate']>, { allowed: true }>['caller'];
const executePath = '/api/delegated-tool-calls';
export const commandBodyLimit = 64 * 1024;
export const gapListDescriptor = { id: 'tool_gaps_list', readOnly: true } as const;

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? value as Record<string, unknown> : {};
}

async function readCall(request: Request, report?: AdminFailure) {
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
  } catch (error) { if (error instanceof SyntaxError || error instanceof TypeError) return {}; throw error; }
  finally { void reader.cancel().catch((error: unknown) => { if (!(error instanceof TypeError)) report?.({ operation: 'admin.activity.inspect', error }); }); }
}

function envelopeCommand(id: string, args: Record<string, unknown>, resolveCommandId: (id: string) => string) {
  if (id === 'difm_command_dispatch' && typeof args.toolId === 'string') return args.toolId;
  if (['invoke', 'find', 'get'].includes(id) && typeof args.command === 'string') return resolveCommandId(args.command);
}

function isBrowserCommand(command: string, candidate: unknown): candidate is string {
  return typeof candidate === 'string' && isBrowserTool(candidate)
    && ['integration.call', 'plugin.callRead', 'call_external_mcp_tool', 'invoke_plugin_tool'].includes(command);
}

function commandSource({ id, browser }: { id: string; browser: boolean }) {
  return browser || id.startsWith('tab.') || id === 'logins.fill' ? 'browser' as const : 'command' as const;
}

async function commandInput(request: Request, resolveCommandId: (id: string) => string, report?: AdminFailure) {
  const call = await readCall(request, report);
  const id = typeof call.toolId === 'string' ? call.toolId.trim() || '(invalid command)' : '(invalid command)';
  const args = object(call.input);
  const command = envelopeCommand(id, args, resolveCommandId);
  const input = command === undefined ? call.input : args.input;
  const target = object(input);
  const candidate = target.tool ?? target.toolName;
  const targetId = command ?? id;
  const browser = isBrowserCommand(targetId, candidate);
  return { id, command, tool: browser ? candidate : targetId, source: commandSource({ id: targetId, browser }), input: targetId === 'logins.fill' ? undefined : input };
}

const toolStatuses = [
  ['human_action_required', 'denied'], ['unknown', 'unknown'], ['timed-out', 'timed-out'], ['cancelled', 'cancelled'], ['partial_failure', 'partial-failure'],
  ['invalid', 'invalid'], ['closed', 'denied'], ['declined', 'denied'], ['denied', 'denied'], ['not_sent', 'denied'], ['rate_limited', 'failed'], ['failed', 'failed'], ['error', 'failed'],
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

type Observe = (work: () => void) => void;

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

type CurrentCommand = {
  interruptedApproval?: 'abandoned' | 'expired';
  approvalClosed?: boolean;
  id?: string; login?: (target: LoginAttempt) => void; updateRisk?: (risk: ActivityRow['risk']) => void; tool: string; read?: boolean; approval?: ActivityRow['approval']; outcome?: ActivityRow['outcome'];
};
const active = new AsyncLocalStorage<CurrentCommand>();

// The delegated call can settle before its pending review reports a decision.
export function noteApprovalInterruption(status: unknown) {
  const current = active.getStore();
  if (current?.approval !== 'pending') return;
  current.interruptedApproval = status === 'cancelled' ? 'abandoned' : status === 'timed-out' ? 'expired' : undefined;
}

export function auditLoginTarget(target: LoginAttempt) {
  active.getStore()?.login?.(target);
}

export function observeExternalRisk(risk: 'read' | 'write') {
  active.getStore()?.updateRisk?.(risk);
}

type CommandRequest = { request: Request; caller: Auth; handle: () => Promise<Response> };

type ApprovalObservation = { activity: ToolActivity; current: CurrentCommand; safeObservation: Observe };

function reportApproval({ activity, current, approval, safeObservation }: ApprovalObservation & { approval: ActivityRow['approval'] }) {
  if (current.approvalClosed) return;
  current.interruptedApproval = undefined;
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

function wrapRegistration({ registration, activity, safeObservation }: { registration: ToolRegistration; activity: ToolActivity; safeObservation: Observe }): ToolRegistration {
  const { descriptor, handler } = registration;
  return { ...registration, handler: async (context, options) => {
    const current = active.getStore();
    if (!current || current.tool !== descriptor.id) return handler(context, options);
    const output = await handler(context, { ...options, onApprovalStateChange: (state, optional) => {
      options?.onApprovalStateChange?.(state, optional);
      reportApproval({ activity, current, safeObservation, approval: state.pending ? 'pending' : state.decision ?? 'unknown' });
    } });
    const dispatched = descriptor.id === 'difm_command_dispatch' ? object(output) : undefined;
    const data = dispatched ? dispatched.output : output;
    current.outcome = dispatched?.ok === false
      ? resultOutcome({ status: dispatched.code, isError: true }) : resultOutcome({ output: data }, current.read);
    if (object(context.input).toolId === 'undo.apply') observeUndo(current, data);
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

function bindAttemptObservers({ current, activity, tool, safeObservation }: { current: CurrentCommand; activity: ToolActivity; tool: string; safeObservation: Observe }) {
  const { id } = current;
  if (!id) return;
  current.updateRisk = (risk) => safeObservation(() => activity.risk(id, risk));
  if (tool === 'logins.fill') current.login = (target) => {
    safeObservation(() => activity.login(id, target));
    if (!target.needsApproval) reportApproval({ activity, current, safeObservation, approval: 'not-required' });
  };
}

const stoppedMessages = {
  declined: 'Approval was declined.',
  expired: 'Approval expired.',
  abandoned: 'Approval was cancelled.',
};

// A stopped approval can reach the boundary as Jini's generic cancellation fault.
function approvalStoppedResponse(response: Response, body: Record<string, unknown>, observation: ApprovalObservation) {
  if (response.status !== 500 || object(body.error).code !== 'INTERNAL_ERROR') return;
  const { current } = observation;
  if (current.approval === 'pending' && current.interruptedApproval) {
    reportApproval({ ...observation, approval: current.interruptedApproval });
  }
  const { approval } = current;
  if (approval !== 'declined' && approval !== 'expired' && approval !== 'abandoned') return;
  // A late callback must not rewrite the decision after the caller sees the conflict.
  current.approvalClosed = true;
  const message = stoppedMessages[approval] + ' The action was not started.';
  return { outcome: approval === 'declined' ? 'denied' as const : 'cancelled' as const,
    response: Response.json({ error: { code: 'CONFLICT', approval, message } }, { status: 409 }) };
}

function bindObservation(report?: AdminFailure): Observe {
  return (work) => {
    try { work(); } catch (error) { report?.({ operation: 'admin.activity.command', error }); }
  };
}

function bindSearchObservation(activity: ToolActivity, agentForRun: (runId: string) => string) {
  return ({ attemptId, runId, principalId, toolId, phase }: ToolAttemptEvent) => {
    if (toolId !== 'search_tools' || phase !== 'completed') return;
    const id = activity.begin({ id: attemptId, runId, principal: principalId, agent: agentForRun(runId),
      source: 'command', tool: toolId, descriptor: { id: toolId, readOnly: true }, input: undefined });
    activity.finish(id, 'completed', 0);
  };
}

function initialApproval({ agentNeedsPerson, risk }: CommandInfo) {
  return agentNeedsPerson || ['external', 'destructive', 'secret', 'bulk'].includes(risk) ? 'required' : 'not-required';
}

const activityRisks: Record<CommandInfo['risk'], ActivityRow['risk']> = {
  read: 'read', 'local-reversible': 'write', bulk: 'write', external: 'write', destructive: 'destructive', secret: 'credential',
};

function activityRisk({ id, risk }: CommandInfo, viewOnly?: ReadonlySet<string>) {
  return viewOnly?.has(id) ? 'read' : activityRisks[risk];
}

/** Observe the authenticated Jini request before its validation and policy gates run. */
export function bindCommandActivity<C extends Caller>({ activity, registry, agentForRun, resolveCommandId, report, viewOnly }: {
  activity: ToolActivity; registry: Pick<CommandRegistry<C>, 'describe'>; agentForRun: (runId: string) => string;
  resolveCommandId: (id: string) => string; report?: AdminFailure;
  /** Commands the host declares as only moving the view, so their rows are not listed as changes. */
  viewOnly?: ReadonlySet<string>;
}) {
  const safeObservation = bindObservation(report);
  const descriptors = new Map<string, ToolDescriptor>([[gapListDescriptor.id, gapListDescriptor]]);
  const wrap = (registrations: readonly ToolRegistration[]) => registrations.map((registration) => {
    descriptors.set(registration.descriptor.id, registration.descriptor);
    return wrapRegistration({ activity, registration, safeObservation });
  });
  async function execute({ request, caller, handle }: CommandRequest) {
    const call = await commandInput(request, resolveCommandId, report);
    const { runId, principalId } = caller;
    const started = performance.now();
    const command = call.command === undefined ? undefined : registry.describe(call.command);
    const current: CurrentCommand = { tool: call.id, read: command?.risk === 'read' };
    const risk = command && activityRisk(command, viewOnly);
    safeObservation(() => {
      current.id = activity.begin({ runId, principal: principalId, agent: agentForRun(runId),
        tool: call.tool, source: call.source, input: call.input, descriptor: call.command === undefined ? descriptors.get(call.id) : undefined });
      if (risk) activity.risk(current.id, risk);
      if (command) activity.approval(current.id, initialApproval(command));
    });
    bindAttemptObservers({ current, activity, tool: call.tool, safeObservation });
    const { id } = current;
    let outcome: ActivityRow['outcome'] = 'unknown';
    try {
      const response = await active.run(current, handle);
      const body = await readResponse(response);
      outcome = settledOutcome({ response, body, current, aborted: request.signal.aborted });
      if (call.command !== undefined && !command && outcome !== 'denied') outcome = 'unknown-tool';
      if (object(body.error).message === 'this operation was denied during confirmation') {
        reportApproval({ activity, current, safeObservation, approval: 'declined' });
      }
      const stopped = approvalStoppedResponse(response, body, { activity, current, safeObservation });
      if (stopped) { outcome = stopped.outcome; return stopped.response; }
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
  return { wrap, dispatch, observeResult, observeSearch: bindSearchObservation(activity, agentForRun) };
}

export type CommandActivity = ReturnType<typeof bindCommandActivity>;
