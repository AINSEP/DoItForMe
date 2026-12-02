import { useEffect, useState } from 'react';
import type { ActionModesBridge } from '../../../contracts/action-modes.ts';
import { readBridge } from '../../bridge.ts';

export const actionBridge = () => readBridge({ win: window })?.actionModes;

export function useActionData<T>(bridge: ActionModesBridge | undefined, read: (bridge: ActionModesBridge) => Promise<T>) {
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

export const readModeState = (bridge: ActionModesBridge) => bridge.request({ action: 'state' });
export const readModeAudit = (bridge: ActionModesBridge) => bridge.request({ action: 'audit' });
