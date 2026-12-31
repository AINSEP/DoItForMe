import { randomUUID } from 'node:crypto';
import { ToolInputError } from '@jini-ai/core';
import type { EventLog, RunAgentPayload } from '@jini-ai/protocol';
import { redactData } from '@difm/contracts';
import { phoneRunHash, type PhoneRunStatus } from '@difm/contracts';
import { appToolEngineNotice, missingEngineNotice } from '../core/open-code.ts';
import { recoveredRun } from './chat-runs.ts';
import { streamChatRun } from './chat-run-stream.ts';
import type { Reply } from './chat-run-projection.ts';
import type { PhoneExecutionPort, PhoneRoute, PhoneScope, AgentSelection, PhoneAttachment, PhoneDecision as Decision } from '@difm/contracts';
import { bindPhoneReviews, phoneText, type PhoneReviewRequest } from './phone-reviews.ts';
import type { PhoneRunStore } from './phone-run-store.ts';


type Ports = {
  store: PhoneRunStore; selection: { read: () => AgentSelection | null }; chat: () => Promise<PhoneExecutionPort>;
  history: Promise<EventLog>; link: (id: string) => string; artifacts: { load: (item: { id: string; name: string }) => Promise<PhoneAttachment | undefined> }; usesScopedChatMcp: (input: { id: string; model?: string }) => boolean; report?: import('@difm/contracts').ChatFailureReporter;
};

type Active = { id: string; thread: string; prompt: string; route: PhoneRoute; controller: AbortController; signal: AbortSignal };


export function phoneResultLink({ configured, browser }: { configured?: string; browser?: string }) {
  const parsed = configured && configured.length <= 900 && URL.canParse(configured) ? new URL(configured) : undefined;
  const base = parsed?.protocol === 'https:' && !parsed.username && !parsed.password && !parsed.search
    ? parsed.href : browser;
  return (id: string) => base ? new URL(phoneRunHash(id), base).href : `difm:/${phoneRunHash(id)}`;
}

async function sendText(route: PhoneRoute, input: Parameters<PhoneRoute['send']>[0], report?: Ports['report']) {
  try { return (await route.send(input)).kind === 'delivered'; }
  catch (error) { report?.({ operation: 'phone.send', error }); return false; }
}

function lineFor(result: Reply) {
  return phoneText(result.content || result.events.find((event) => event.kind === 'status')?.label || '');
}

/** A reply cut off at the output limit is not a completed request. */
function outcomeOf(result: Reply) {
  const complete = result.status === 'succeeded' && !result.cutOff;
  return { status: complete ? 'completed' as const : 'failed' as const, text: lineFor(result) };
}

function bindExecution({ store, selection, chat, history, usesScopedChatMcp, report }: Ports) {
  return async ({ run, scope, progress }: { run: Active; scope: PhoneScope; progress: (text: string) => void }) => {
    await history;
    scope.check();
    const selected = selection.read() ?? { agentId: 'codex' };
    const { agentId, model, reasoning } = selected;
    const { host, isAgentInstalled } = await chat();
    scope.check();
    if (!isAgentInstalled({ id: agentId })) return { status: 'failed' as const, text: missingEngineNotice(agentId) };
    if (!usesScopedChatMcp({ id: agentId, model })) {
      return { status: 'failed' as const, text: appToolEngineNotice };
    }
    const previous = store.previous(run.thread).map(({ prompt, result }) => ({
      user: prompt, assistant: result.slice(0, 1800),
    }));
    const prompt = previous.length
      ? `Earlier turns in this phone chat (context only):\n${JSON.stringify(previous)}\n\nLatest request:\n${run.prompt}`
      : run.prompt;
    const { runId } = await host.startTurn({ prompt, agentId }, {
      model, reasoning, scope: { externalWritesAllowed: false, toolProfile: 'phone', phone: scope, libraryChatId: run.id },
    });
    let cancellation: Promise<unknown> | undefined;
    const cancel = () => cancellation ??= host.lifecycle.cancel({ runId, reason: 'The phone run stopped.' }).catch((error: unknown) => { report?.({ operation: 'phone.cancel', error }); });
    run.signal.addEventListener('abort', cancel, { once: true });
    if (run.signal.aborted) void cancel();
    try {
      store.link(runId, agentId, run.id);
      const result = await collectReply({ host, run, runId, agentId, progress });
      return outcomeOf(result);
    } catch (error) {
      await cancel();
      if (!run.signal.aborted) throw error;
      const log = await history;
      const replay = await log.replay({ runId, afterCursor: null });
      const result = recoveredRun({ agentId, entries: replay.kind === 'ok' ? replay.entries : [] });
      return { status: 'stopped' as const, text: phoneText(result.content) };
    } finally {
      run.signal.removeEventListener('abort', cancel);
    }
  };
}

function toolActivity(payload: RunAgentPayload) {
  if (payload.type === 'tool_use') {
    const { bridgeCall, name, input } = payload;
    return { label: phoneText(bridgeCall?.name ?? name), detail: (JSON.stringify(redactData(bridgeCall?.input ?? input)) ?? '').slice(0, 1800) };
  }
  if (payload.type === 'tool_result') return { label: payload.isError ? 'Tool error' : 'Tool result', detail: phoneText(payload.content).slice(0, 1800) };
}

async function collectReply({ host, run, runId, agentId, progress }: {
  host: PhoneExecutionPort['host']; run: Active; runId: string; agentId: string; progress: (text: string) => void;
}) {
  let finish!: (reply: Reply) => void;
  const result = new Promise<Reply>((resolve) => { finish = resolve; });
  let lastUpdate = Date.now();
  await streamChatRun({ lifecycle: host.lifecycle, runId, agentId, finish,
    observe: ({ kind, payload }) => {
      if (kind !== 'agent') return;
      if (payload.type === 'tool_use') {
        if (Date.now() - lastUpdate >= 8_000) {
          lastUpdate = Date.now();
          progress('Do It For Me is working on your request.');
        }
      }
    },
  });
  const signal = AbortSignal.any([AbortSignal.timeout(11 * 60_000), run.signal]);
  await host.lifecycle.waitForTerminal({ runId }, { signal });
  return Promise.race([result, new Promise<never>((_, reject) => {
    const timer = setTimeout(() => reject(new Error('The run stream ended without a final reply.')), 5_000);
    timer.unref();
    void result.then(() => clearTimeout(timer));
  })]);
}

async function deliverResult({ store, run, status, result, artifacts, link, report }: {
  store: PhoneRunStore; run: Active; status: PhoneRunStatus; result: string; artifacts: Ports['artifacts']; link: string; report?: Ports['report'];
}) {
  const { route, id } = run;
  const failures: string[] = [];
  for (const item of store.files(id)) {
    try {
      const attachment = await artifacts.load(item);
      if (attachment && (await route.attach(attachment)).kind === 'delivered') continue;
    } catch (error) { report?.({ operation: 'phone.deliverAttachment', error }); }
    failures.push(item.name);
  }
  const heading = `Do It For Me · ${status}\n${link}`;
  const note = failures.length ? `\n\nAvailable in Do It For Me. Chat delivery could not be confirmed for ${failures.join(', ')}.` : '';
  const body = result.length > 2000 ? result.slice(0, 2000) + '…' : result;
  if (!await sendText(route, { text: [heading, body].filter(Boolean).join('\n\n') + note }, report) && route.current()) {
    store.activity(id, 'Chat delivery', 'The final message could not be confirmed. The full result is saved here.');
  }
}

function scopeFor({ run, store, reviews, queue, link }: {
  run: Active; store: PhoneRunStore; reviews: ReturnType<typeof bindPhoneReviews>; queue: (input: Parameters<PhoneRoute['send']>[0]) => void; link: string;
}): PhoneScope {
  const { id, signal, route } = run;
  const check = () => {
    signal.throwIfAborted();
    if (!route.current()) throw new ToolInputError({ message: 'The paired channel is unavailable.' });
  };
  const confirmReview: PhoneScope['confirmReview'] = async (request, callerSignal) => {
    check();
    const outcome = await reviews.ask({ runId: id, pairingId: route.pairing.id, request,
      signal: AbortSignal.any([signal, callerSignal]), active: route.current,
      notify: ({ text, approval }) => queue({ text: text + '\n' + link, approval }),
    });
    if (outcome.kind === 'approve') { check(); return { confirmed: true }; }
    return { confirmed: false, result: { cancelled: true, reason: outcome.kind } };
  };
  return {
    id, signal, check, confirmReview,
    recordActivity: (payload) => {
      const row = toolActivity(payload);
      if (row) store.activity(id, row.label, row.detail);
    },
    confirm: ({ context, request }) => confirmReview(request, context.signal),
  };
}

function bindRunWork({ ports, reviews }: { ports: Ports; reviews: ReturnType<typeof bindPhoneReviews> }) {
  const { store, link, artifacts, report } = ports;
  const execute = bindExecution(ports);
  return async (run: Active) => {
    const { route, id, signal } = run;
    const url = link(id);
    let outbound = Promise.resolve();
    const queue = (input: Parameters<PhoneRoute['send']>[0]) => {
      outbound = outbound.then(async () => { if (route.current()) await sendText(route, input, report); });
    };
    const scope = scopeFor({ run, store, reviews, queue, link: url });
    const progress = (text: string) => queue({ text });
    progress(`Do It For Me started your request.\n${url}`);
    const heartbeat = setInterval(() => {
      if (!route.current()) run.controller.abort();
      else if (!store.latest(route.pairing.id)?.waiting) progress('Do It For Me is still working on your request. Use /status for details.');
    }, 45_000);
    heartbeat.unref();
    let outcome: { status: PhoneRunStatus; text: string };
    try { outcome = await execute({ run, scope, progress }); }
    catch (error) { if (!signal.aborted) report?.({ operation: 'phone.execute', error }); outcome = { status: 'failed', text: 'The run could not finish. Check the selected agent and its login in Do It For Me.' }; }
    finally { clearInterval(heartbeat); }
    if (signal.aborted) outcome.status = 'stopped';
    run.controller.abort();
    store.finish(id, outcome.status, outcome.text);
    await outbound;
    if (route.current()) await deliverResult({ store, run, status: outcome.status, result: outcome.text, artifacts, link: url, report });
  };
}

function describeRun({ store, pairingId, link }: { store: PhoneRunStore; pairingId: string; link: Ports['link'] }) {
  const run = store.latest(pairingId);
  if (!run) return 'No phone runs yet. Send a message to start one.';
  const pending = store.detail(run.id).reviews.find(({ state }) => state === 'pending');
  return `Do It For Me · ${pending ? 'waiting for approval ' + pending.id : run.status}\n${link(run.id)}`;
}

function applyReviewCommand({ reviews, id, pairingId, decision }: {
  reviews: ReturnType<typeof bindPhoneReviews>; id?: string; pairingId: string; decision: Decision;
}) {
  if (!id) return 'Use /approve <id> or /deny <id> with the ID from the review message.';
  if (!reviews.decide({ id, decision, pairingId })) return 'That review is no longer available.';
  return decision === 'approve' ? 'Approved.' : 'Denied.';
}

function applyCommand({ route, text, store, current, reviews, link }: {
  route: PhoneRoute; text: string; store: PhoneRunStore; current?: Active; reviews: ReturnType<typeof bindPhoneReviews>; link: Ports['link'];
}) {
  const [command, ...args] = text.trim().toLowerCase().split(/\s+/u);
  const pairingId = route.pairing.id;
  const decide = (decision: Decision) => applyReviewCommand({ reviews, id: args.length === 1 ? args[0] : undefined, pairingId, decision });
  const running = () => current && store.latest(pairingId)?.status === 'running';
  const handlers = new Map<string, () => string>([
    ['/status', () => describeRun({ store, pairingId, link })],
    ['/stop', () => {
      if (!current || !running()) return 'No active phone run.';
      current.controller.abort();
      return 'Stopping the current run.';
    }],
    ['/new', () => {
      if (running()) return 'Use /stop or let the current run finish before starting a new conversation.';
      store.setThread(pairingId, randomUUID());
      return 'Started a new conversation. Send your next request.';
    }],
    ['/approve', () => decide('approve')],
    ['/deny', () => decide('reject')],
  ]);
  return handlers.get(command ?? '')?.() ?? 'Commands: /status, /stop, /approve <id>, /deny <id>, /new.';
}

function recoverPhoneRuns({ store, history }: Pick<Ports, 'store' | 'history'>) {
  store.cancelReviews();
  return history.then(async (log) => {
    for (const { id, hostRunId, agentId } of store.running()) {
      const replay = hostRunId ? await log.replay({ runId: hostRunId, afterCursor: null }) : undefined;
      const reply = recoveredRun({ agentId: agentId ?? '', entries: replay?.kind === 'ok' ? replay.entries : [] });
      store.finish(id, 'interrupted', lineFor(reply));
    }
  });
}

export function bindPhoneChat(ports: Ports) {
  const { store, link, report } = ports;
  const reviews = bindPhoneReviews(store);
  const work = bindRunWork({ ports, reviews });
  const recovery = recoverPhoneRuns(ports);
  void recovery.catch((error: unknown) => report?.({ operation: 'phone.recover', error }));
  const active = new Map<string, Active>();
  const pending = new Set<Promise<unknown>>();
  const shutdown = new AbortController();
  const track = (job: Promise<unknown>) => {
    pending.add(job);
    void job.catch((error: unknown) => report?.({ operation: 'phone.settle', error })).finally(() => pending.delete(job));
  };
  const reply = (route: PhoneRoute, text: string) => track(sendText(route, { text }, report));
  return {
    receive: async ({ route, text }: { route: PhoneRoute; text: string }) => {
      text = phoneText(text);
      await recovery;
      if (shutdown.signal.aborted || !route.current() || !text.trim()) return;
      const pairingId = route.pairing.id;
      const current = active.get(pairingId);
      if (text.trim().startsWith('/')) return reply(route, applyCommand({ route, text, store, current, reviews, link }));
      if (current) return reply(route, 'A phone run is still finishing. Use /status or /stop.');
      const id = randomUUID();
      const thread = store.thread(pairingId) ?? id;
      store.setThread(pairingId, thread);
      const prompt = phoneText(text);
      store.create({ id, channel: route.channel, pairingId, thread, prompt, at: Date.now(), title: prompt.trim().split('\n', 1)[0]!.slice(0, 90) });
      const controller = new AbortController();
      const signal = AbortSignal.any([controller.signal, shutdown.signal, route.signal, AbortSignal.timeout(10 * 60_000)]);
      const run = { id, thread, prompt, route, controller, signal };
      active.set(pairingId, run);
      track(work(run).finally(() => active.delete(pairingId)));
    },
    reviews,
    stopRun: (id: string) => {
      const run = [...active.values()].find((entry) => entry.id === id);
      if (!run || store.detail(id).status !== 'running') return false;
      run.controller.abort();
      return true;
    },
    stop: () => shutdown.abort(),
    drain: () => Promise.allSettled([recovery, ...pending]),
  };
}
