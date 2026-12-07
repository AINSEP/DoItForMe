import { invoke } from '../bridge.ts';
import type { RecoveryPort } from './boundaries.tsx';

export const rendererRecovery: RecoveryPort = {
  track: (input) => invoke('diagnostics.render.record', input),
  reload: () => invoke('diagnostics.page.reload', {}),
};
