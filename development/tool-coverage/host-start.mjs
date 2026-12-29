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
  const ended = once(child, 'close');
  const lines = createInterface({ input: child.stdout });

  async function started(url, limitMs = 45_000) {
    const begin = Date.now();
    const listening = new Promise((done) => lines.on('line', (line) => {
      if (line.includes('listening at ' + url)) done('listening');
    }));
    const outcome = await Promise.race([listening, ended.then(() => 'exited'), delay(limitMs, 'slow', { ref: false })]);
    if (outcome === 'listening') return;
    const reason = outcome === 'exited'
      ? `it exited after ${Date.now() - begin} ms (exit code ${child.exitCode}, signal ${child.signalCode})`
      : `it was still running after ${limitMs} ms`;
    throw new Error(`Fixture host did not start: ${reason}.\nLast stdout:\n${lastLines(output.stdout)}\nLast stderr:\n${lastLines(output.stderr)}`);
  }

  async function stop({ graceMs = 30_000 } = {}) {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM');
    // Wait for shutdown and its final output before the fixture removes the profile.
    const result = await Promise.race([ended, delay(graceMs, null, { ref: false })]);
    if (!result) {
      child.kill('SIGKILL');
      await ended;
      throw new Error(`Fixture host did not stop within ${graceMs} ms.\nLast stderr:\n${lastLines(output.stderr)}`);
    }
    const [code, signal] = result;
    if (code !== 0) throw new Error(`Fixture host stopped with exit code ${code}, signal ${signal}.\nLast stderr:\n${lastLines(output.stderr)}`);
  }

  return { started, stop, errors: () => output.stderr };
}
