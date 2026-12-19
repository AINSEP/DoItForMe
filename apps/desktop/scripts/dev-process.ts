import { spawn, type ChildProcess } from 'node:child_process';

type StopSignal = 'SIGINT' | 'SIGTERM' | 'SIGKILL';

function signalGroup(pid: number, signal: StopSignal) {
  try { process.kill(-pid, signal); }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error; }
}

function signalChild({ child, group, signal }: { child: ChildProcess; group: boolean; signal: StopSignal }) {
  if (!child.pid) return;
  if (process.platform === 'win32') {
    const taskkill = spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
    taskkill.on('error', () => {});
  } else if (group) signalGroup(child.pid, signal);
  else child.kill(signal);
}

type Child = { command: string; args: string[]; cwd: string; env: NodeJS.ProcessEnv; group?: boolean };

export function launchChild({ command, args, cwd, env, group = false }: Child, { start = spawn } = {}) {
  const detached = group && process.platform !== 'win32';
  const child = start(command, args, { cwd, env, detached, stdio: 'inherit' });
  const exited = new Promise<number>((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', (code, signal) => resolve(code ?? (signal === 'SIGINT' || signal === 'SIGTERM' ? 0 : 1)));
  });
  let stopping = false;
  const stop = (signal: StopSignal = 'SIGTERM') => {
    if (!child.pid || stopping) return;
    stopping = true;
    signalChild({ child, group, signal });
    const timer = setTimeout(() => signalChild({ child, group, signal: 'SIGKILL' }), 15_000);
    timer.unref();
    child.once('exit', () => clearTimeout(timer));
  };
  // Windows sends the whole tree on stop. After exit its PID may be reused.
  return { child, exited, stop, reap: () => { if (detached && child.pid) signalGroup(child.pid, 'SIGKILL'); } };
}
