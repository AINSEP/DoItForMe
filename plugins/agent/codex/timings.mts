import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import type { CodexStartupPhase, ObserveRunStartup } from './startup-contracts.mjs';
// The host supplies the shared wire validators. The unpacked adapter cannot resolve app.asar dependencies.
type RunStartPayload = { agentId?: string };
type RunEndPayload = { status: string; sessionRef?: unknown };
type RunAgentPayload = { type: string; label?: string; delta?: string; sessionId?: unknown };
type EngineIdentity = { chatEngineIds: readonly string[]; nativeSessionId: (input: unknown) => string | undefined };

type Trace = {
  id: string; agentId: string; started: number; seen: Set<CodexStartupPhase>; runId?: string;
  expected: number; described: number; describeMs: number;
  requestedSession?: string; sessionId?: string;
};

type Details = { count?: number; handlerMs?: number; status?: string; sessionId?: string; resumed?: boolean };

function observeAgent(payload: RunAgentPayload, mark: (phase: CodexStartupPhase) => void) {
  if (payload.type === 'status' && payload.label === 'initializing') mark('adapter_initialized');
  if (payload.type === 'status' && payload.label === 'starting_model') mark('starting_model');
  if (payload.type === 'text_delta' && payload.delta?.trim()) {
    mark('first_output');
    mark('first_text');
  }
  if (payload.type === 'tool_use' || payload.type === 'a2ui' || payload.type === 'mcp-ui') mark('first_output');
}

export class CodexStartupTimings {
  readonly #active = new AsyncLocalStorage<Trace>();
  readonly #runs = new Map<string, Trace>();
  readonly #now: () => number;
  #write?: (line: string) => void;
  readonly enabled: boolean;
  readonly #identity: EngineIdentity;

  constructor({ write, now, ...identity }: EngineIdentity & { write?: (line: string) => void; now: () => number }) {
    this.#identity = identity;
    this.#now = now;
    this.#write = write;
    this.enabled = Boolean(write);
  }

  #create(agentId: string, started = this.#now()): Trace {
    return { id: randomUUID(), agentId, started, seen: new Set(), expected: 0, described: 0, describeMs: 0 };
  }

  current() { return this.#active.getStore(); }
  get(runId: string) { return this.#runs.get(runId); }
  forget = (runId: string) => { this.#runs.delete(runId); };

  mark(trace: Trace | undefined, phase: CodexStartupPhase, extra?: Details) {
    if (!trace || trace.seen.has(phase)) return;
    trace.seen.add(phase);
    try {
      const label = trace.agentId === 'codex' ? 'codex-startup' : 'engine-startup';
      this.#write?.(`[difm:${label}] ` + JSON.stringify({ traceId: trace.id, agentId: trace.agentId, runId: trace.runId, phase,
        elapsedMs: phase === 'turn_received' ? 0 : Math.round((this.#now() - trace.started) * 10) / 10, ...extra }));
    } catch (error) {
      // Disable a broken diagnostic sink without interrupting the current turn.
      if (!(error instanceof Error && error.name === 'AbortError')) this.#write = undefined;
    }
  }

  turn = <T,>(agentId: string, call: () => T, receivedAt?: number): T => {
    if (!this.enabled || !this.#identity.chatEngineIds.includes(agentId)) return call();
    const parent = this.current();
    const trace = parent?.agentId === agentId && !parent.runId ? parent : this.#create(agentId, receivedAt);
    this.mark(trace, 'turn_received');
    this.mark(trace, receivedAt === undefined ? 'host_turn' : 'chat_preparation');
    return this.#active.run(trace, call);
  };

  execute = <T,>(runId: string, call: () => T, requestedSession?: string | null): T => {
    const trace = this.get(runId);
    if (!trace) return call();
    trace.requestedSession = this.#identity.nativeSessionId(requestedSession);
    this.mark(trace, 'executor_enter');
    return this.#active.run(trace, call);
  };

  #start(runId: string, agentId: string) {
    const active = this.current();
    const trace = active?.agentId === agentId ? active : this.#create(agentId);
    trace.runId = runId;
    this.#runs.set(runId, trace);
    this.mark(trace, 'turn_received');
    this.mark(trace, 'run_created');
  }

  #agent(trace: Trace, payload: RunAgentPayload) {
    if (payload.type === 'status') trace.sessionId = this.#identity.nativeSessionId(payload.sessionId) ?? trace.sessionId;
    observeAgent(payload, (phase) => this.mark(trace, phase));
  }

  #end(trace: Trace, { status, sessionRef }: RunEndPayload) {
    const sessionId = this.#identity.nativeSessionId(sessionRef) ?? trace.sessionId;
    this.mark(trace, 'run_end', { status, sessionId, resumed: Boolean(sessionId && sessionId === trace.requestedSession) });
  }

  observe: ObserveRunStartup = ({ runId, event, data }) => {
    if (!this.enabled) return;
    if (event === 'start') {
      const { agentId } = data as RunStartPayload;
      if (agentId && this.#identity.chatEngineIds.includes(agentId)) this.#start(runId, agentId);
    }
    const trace = this.get(runId);
    if (!trace) return;
    if (event === 'stdout') this.mark(trace, 'first_stdout');
    if (event === 'agent') this.#agent(trace, data as RunAgentPayload);
    if (event === 'end') {
      this.#end(trace, data as RunEndPayload);
      this.forget(runId);
    }
  };

  bridgeDescribe = async (runId: string, handle: () => Promise<Response>) => {
    const trace = this.get(runId);
    if (!trace || trace.described >= trace.expected) return handle();
    const started = this.#now();
    this.mark(trace, 'bridge_catalog_start', { count: trace.expected });
    const response = await handle();
    trace.describeMs += this.#now() - started;
    if (response.ok && ++trace.described === trace.expected) {
      this.mark(trace, 'bridge_catalog_end', { count: trace.described, handlerMs: Math.round(trace.describeMs * 10) / 10 });
    }
    return response;
  };
}
