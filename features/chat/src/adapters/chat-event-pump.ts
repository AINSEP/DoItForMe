/** Handle ordinary live events immediately, but return to libuv during a replay or a burst. */
export function createChatEventPump<T>({ consume, onError }: { consume: (event: T) => void; onError: (error: unknown) => void }) {
  let pending: T[] = [];
  let head = 0;
  let count = 0;
  let started = 0;
  let scheduled: ReturnType<typeof setImmediate> | undefined;
  let closed = false;
  const close = () => {
    closed = true;
    clearImmediate(scheduled);
    pending = [];
    head = 0;
  };
  const process = (event: T) => {
    try { consume(event); }
    catch (error) { close(); onError(error); }
  };
  const exhausted = () => count >= 64 || performance.now() - started >= 8;
  const next = () => {
    started = performance.now();
    count = 0;
    while (!closed && head < pending.length && !exhausted()) {
      const index = head++;
      const event = pending[index]!;
      // Do not retain already consumed payloads while newer ones wait.
      delete pending[index];
      count++;
      process(event);
    }
    if (head < pending.length) scheduled = setImmediate(next);
    else {
      head = 0;
      pending = [];
      scheduled = undefined;
    }
  };
  return {
    accept(event: T) {
      if (closed) return;
      if (!scheduled) {
        started = performance.now();
        count = 0;
        scheduled = setImmediate(next);
      }
      if (head < pending.length || exhausted()) pending.push(event);
      else { count++; process(event); }
    },
    close,
  };
}
