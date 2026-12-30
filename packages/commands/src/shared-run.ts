/**
 * One run that several callers wait for. Its signal aborts only once every one of them has left,
 * so one caller leaving cannot cancel the run for another; a caller without a signal never leaves.
 */
export function sharedSignal() {
  const controller = new AbortController();
  let waiting = 0;
  return {
    signal: controller.signal,
    join(signal: AbortSignal | undefined) {
      waiting++;
      if (!signal) return;
      const leave = () => { if (--waiting === 0) controller.abort(signal.reason); };
      if (signal.aborted) leave();
      else signal.addEventListener('abort', leave, { once: true });
    },
  };
}
