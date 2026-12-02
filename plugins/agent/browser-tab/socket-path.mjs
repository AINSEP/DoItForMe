import { createHash } from 'node:crypto';
import path from 'node:path';

export function socketPath(profile) {
  const id = createHash('sha256').update(profile).digest('hex').slice(0, 24);
  return path.join('/tmp', `difm-chrome-${process.getuid()}-${id}`, 'bridge.sock');
}
