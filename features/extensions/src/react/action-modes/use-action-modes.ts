import { useEffect, useState } from 'react';
import type { ActionModeActions } from '../ui-actions.ts';


export function useActionData<T>(bridge: ActionModeActions | undefined, read: (bridge: ActionModeActions) => Promise<T>) {
  const [value, setValue] = useState<T>();
  const [failed, setFailed] = useState(false);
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
  }, [bridge, read]);
  return { value, failed, setValue };
}

export const readModeState = (bridge: ActionModeActions) => bridge.run({ action: 'state' });
export const readModeAudit = (bridge: ActionModeActions) => bridge.run({ action: 'audit' });
