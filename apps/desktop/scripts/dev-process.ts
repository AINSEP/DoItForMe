import { spawn, type ChildProcess } from 'node:child_process';

function killTree({ pid, force }: { pid: number; force: boolean }) {
  if (process.platform === 'win32') {
    const child = spawn('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
    child.on('error', () => {});
    return;
  }
  try { process.kill(-pid, force ? 'SIGKILL' : 'SIGTERM'); }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error; }
}

type Child = { command: string; args: string[]; cwd: string; env: NodeJS.ProcessEnv; graceful?: boolean };

export function launchChild({ command, args, cwd, env, graceful = false }: Child, { start = spawn } = {}) {
  const child = start(command, args, { cwd, env, detached: process.platform !== 'win32', stdio: 'inherit' });
  const exited = new Promise<number>((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', (code, signal) => resolve(code ?? (signal === 'SIGINT' || signal === 'SIGTERM' ? 0 : 1)));
  });
  let stopping = false;
  const stop = () => {
    if (!child.pid || stopping) return;
    stopping = true;
    if (graceful && process.platform !== 'win32') child.kill('SIGTERM');
    else killTree({ pid: child.pid, force: false });
    const timer = setTimeout(() => { if (child.pid) killTree({ pid: child.pid, force: true }); }, 15_000);
    timer.unref();
    child.once('exit', () => clearTimeout(timer));
  };
  return { child, exited, stop, reap: () => reapGroup({ child }) };
}

function reapGroup({ child }: { child: ChildProcess }) {
  // Windows sends the whole tree on stop. After exit its PID may be reused.
  if (child.pid && process.platform !== 'win32') killTree({ pid: child.pid, force: true });
}
