import { spawn } from 'node:child_process';
import { devStopSignals } from './dev-process.ts';

const [, , command, ...args] = process.argv;
if (!command || !process.connected) throw new Error('Start the dev process group through its launcher.');

// The IPC channel closes even when the launcher is killed without running cleanup.
process.once('disconnect', () => process.kill(-process.pid, 'SIGKILL'));
// The launcher signals the whole group. Give the application time to handle the signal.
const waitForChild = () => {};
for (const signal of devStopSignals) process.on(signal, waitForChild);
const child = spawn(command, args, { stdio: 'inherit' });
child.once('error', (error) => {
  console.error('[difm]', error.message);
  process.exit(1);
});
child.once('exit', (code, signal) => {
  if (!signal) process.exit(code ?? 1);
  process.removeListener(signal, waitForChild);
  process.kill(process.pid, signal);
});
