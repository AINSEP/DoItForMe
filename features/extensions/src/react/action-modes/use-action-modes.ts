import { useEffect, useState } from 'react';
import type { ActionModeActions } from '../ui-actions.ts';


export function useActionData<T>(bridge: ActionModeActions | undefined, read: (bridge: ActionModeActions) => Promise<T>) {
  const [value, setValue] = useState<T>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!bridge) return;
    let version = 0;
    const refresh = () => {
      const current = ++version;
      void read(bridge).then((result) => {
        if (version === current) { setValue(result); setFailed(false); }
      }, () => { if (version === current) setFailed(true); });
    };
    refresh();
    const unsubscribe = bridge.onChanged({ listener: refresh });
    return () => { version++; unsubscribe(); };
  }, [bridge, read, attempt]);
  // Clearing the failure takes the Retry button away until this read settles.
  const retry = () => { setFailed(false); setAttempt((current) => current + 1); };
  return { value, failed, setValue, retry };
}

export const readModeState = (bridge: ActionModeActions) => bridge.run({ action: 'state' });
export const readModeAudit = (bridge: ActionModeActions) => bridge.run({ action: 'audit' });
