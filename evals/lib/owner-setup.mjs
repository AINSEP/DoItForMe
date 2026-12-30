// A fake of a step the owner does by hand before the assistant is asked for anything. Only its timing is faked.
import { setTimeout as delay } from 'node:timers/promises';
import { setupFailure } from './attempt-errors.mjs';

export async function runOwnerSetup({ action, delaySeconds, limitSeconds }, { wait = delay } = {}) {
  const timers = new AbortController();
  const after = (seconds, value) => wait(seconds * 1000, value, { signal: timers.signal });
  try {
    if (await Promise.race([after(delaySeconds, 'done'), after(limitSeconds, 'late')]) === 'late') {
      throw setupFailure(`Owner setup "${action}" was not finished within ${limitSeconds}s.`);
    }
  } finally { timers.abort(); }
}

export function validateOwnerSetup(step, where) {
  const { ownerSetup } = step;
  if (ownerSetup === undefined) return;
  const seconds = (value) => Number.isFinite(value) && value > 0;
  if (step.say || step.reply || !ownerSetup?.action?.trim?.() || !seconds(ownerSetup.delaySeconds) || !seconds(ownerSetup.limitSeconds)) {
    throw new Error(`${where}: ownerSetup is its own step with an action, delaySeconds and limitSeconds.`);
  }
}
