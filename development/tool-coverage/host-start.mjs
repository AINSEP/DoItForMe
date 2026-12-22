import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { setTimeout as delay } from 'node:timers/promises';
import { redactSecrets } from '@jini-ai/core';

// Redact before cutting: a cut could split a secret so that it no longer matches.
const lastLines = (text) => redactSecrets({ input: text }).trim().split('\n').slice(-20).join('\n') || '(nothing)';

/** Follows a fixture host from its spawn, so a failed start can say whether it crashed or was slow. */
export function watchHost(child) {
  const output = { stdout: '', stderr: '' };
  for (const name of Object.keys(output)) child[name].on('data', (chunk) => { output[name] = (output[name] + chunk).slice(-6000); });
  const ended = once(child, 'exit');
  const lines = createInterface({ input: child.stdout });

  async function started(url, limitMs = 45_000) {
    const begin = Date.now();
    const listening = new Promise((done) => lines.on('line', (line) => {
      if (line.includes('listening at ' + url)) done('listening');
    }));
    const outcome = await Promise.race([listening, ended.then(() => 'exited'), delay(limitMs, 'slow', { ref: false })]);
    if (outcome === 'listening') return;
    // The last output can arrive just after the exit event.
    if (outcome === 'exited') await Promise.race([once(child, 'close'), delay(1000, undefined, { ref: false })]);
    const reason = outcome === 'exited'
      ? `it exited after ${Date.now() - begin} ms (exit code ${child.exitCode}, signal ${child.signalCode})`
      : `it was still running after ${limitMs} ms`;
    throw new Error(`Fixture host did not start: ${reason}.\nLast stdout:\n${lastLines(output.stdout)}\nLast stderr:\n${lastLines(output.stderr)}`);
  }

  return { ended, lines, started, errors: () => output.stderr };
}
