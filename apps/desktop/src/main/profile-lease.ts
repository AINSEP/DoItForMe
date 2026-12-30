import { randomUUID } from 'node:crypto';
import { mkdirSync, realpathSync, rmSync } from 'node:fs';
import path from 'node:path';
import { createDirectoryRunningLock, createDurableJsonFile, createNodeDurableJsonPorts, type DirectoryRunningRecord } from '@jini-ai/platform/fs';

type Mode = 'Desktop' | 'Browser';

export class ProfileInUse extends Error {
  constructor({ userData, record }: { userData: string; record: DirectoryRunningRecord }) {
    super(`Do It For Me ${record.app} (PID ${record.pid}) is already using ${userData}. Close it or set DIFM_USER_DATA_DIR to a different folder.`);
    this.record = record;
  }
  readonly record: DirectoryRunningRecord;
}

export function claimProfile({ userData, mode }: { userData: string; mode: Mode }, {
  ports = createNodeDurableJsonPorts({}), onExit = process.once.bind(process, 'exit'),
} = {}) {
  mkdirSync(userData, { recursive: true, mode: 0o700 });
  const filePath = path.join(realpathSync(userData), '.difm-running.json');
  const file = createDurableJsonFile({ ...ports, filePath, notices: {
    prefix: 'Do It For Me profile', lockTimeout: () => `Timed out claiming Do It For Me data at ${userData}.`,
  } }, { staleMs: Infinity });
  const lock = createDirectoryRunningLock({ file, isAlive: ports.process.isAlive,
    remove: () => rmSync(filePath, { force: true }) },
  ports.process.bootIdentity ? { bootIdentity: ports.process.bootIdentity } : {});
  const token = randomUUID();
  const { acquired, record } = lock.claim({ record: {
    pid: ports.process.pid, port: 0, app: mode, started: new Date(ports.clock.nowMs()).toISOString(), token, scheme: 'http',
  } });
  if (!acquired) throw new ProfileInUse({ userData, record });
  onExit(() => lock.release({ token }));
  return { ready: ({ port }: { port: number }) => lock.update({ token, port }) };
}
