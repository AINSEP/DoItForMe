import type { Job, JobContext, Limits, Run, RuntimePorts } from './types.js';

function stopError({ message }: { message: string }) {
  return new Error(message);
}

function abortOn({ signal }: { signal: AbortSignal }): Promise<never> {
  return new Promise((_, reject) => {
    if (signal.aborted) reject(signal.reason);
    else signal.addEventListener('abort', () => reject(signal.reason), { once: true });
  });
}

export function startExecution({ ports, run, job, limits, controller }: {
  ports: RuntimePorts; run: Run; job: Job; limits: Limits; controller: AbortController;
}) {
  const { signal } = controller;
  const usage = run.usage;
  const deadline = run.startedAt + limits.timeMs;
  let entries = 0;
  let limited = false;
  const stop = ({ message }: { message: string }) => {
    if (signal.aborted) return;
    limited = true;
    controller.abort(stopError({ message }));
  };
  const timeLimit = () => stop({ message: 'Time limit reached.' });
  const cancelTimer = ports.after({ ms: limits.timeMs, fire: timeLimit });
  const check = () => {
    if (ports.now() >= deadline) timeLimit();
    signal.throwIfAborted();
  };
  const context: JobContext = {
    runId: run.id, scheduleId: run.scheduleId, trigger: run.trigger, signal, limits, check,
    reserve: ({ tokens, costMicros }) => {
      check();
      if (!validCharge({ amount: tokens, remaining: limits.tokens - usage.tokens })) stop({ message: 'Token limit reached.' });
      if (!validCharge({ amount: costMicros, remaining: limits.costMicros - usage.costMicros })) stop({ message: 'Cost limit reached.' });
      signal.throwIfAborted();
      usage.tokens += tokens;
      usage.costMicros += costMicros;
    },
    record: ({ text }) => {
      if (!signal.aborted && ++entries <= 100) ports.store.append({ id: run.id, text: text.slice(0, 500) });
    },
  };
  const work = Promise.resolve().then(() => { check(); return ports.run({ job, context }); });
  const outcome = Promise.race([work, abortOn({ signal })]).then((result) => {
    check();
    return { status: 'succeeded' as const, summary: result.summary, result };
  }).catch((error: unknown) => describeOutcome({ signal, limited, error })).finally(cancelTimer);
  return { work, outcome };
}

function validCharge({ amount, remaining }: { amount: number; remaining: number }) {
  return Number.isSafeInteger(amount) && amount >= 0 && amount <= remaining;
}

function describeOutcome({ signal, limited, error }: { signal: AbortSignal; limited: boolean; error: unknown }) {
  const status = limited ? 'limited' : signal.aborted ? 'interrupted' : 'failed';
  const reason: unknown = signal.aborted ? signal.reason : error;
  return { status, result: undefined, summary: reason instanceof Error ? reason.message : 'The job stopped without a result.' } as const;
}
