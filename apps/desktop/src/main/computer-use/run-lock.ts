export const computerBusyMessage = 'Another chat is using the computer. Wait for it to finish or stop it.';

/**
 * Computer control is one mouse and keyboard, so two runs would interleave a snapshot and its action.
 * The first run that acts holds control until it ends or the session stops; there is no timer here.
 * A caller without a run (the owner or an external client) never takes control, but waits while a run holds it.
 */
export function createComputerRunLock() {
  let holder: string | undefined;
  return {
    claim(runId: string | undefined) {
      if (holder !== undefined && holder !== runId) throw new Error(computerBusyMessage);
      holder = runId;
    },
    release(runId: string) { if (holder === runId) holder = undefined; },
    reset() { holder = undefined; },
  };
}
