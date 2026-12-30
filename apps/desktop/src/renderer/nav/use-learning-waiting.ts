import { useEffect, useState } from 'react';
import { reportRendererFailure } from '@difm/chat/react';
import { invoke, readBridge } from '../bridge.ts';

/** Learned items waiting for review, refreshed when memory changes. Zero without the desktop bridge. */
export function useLearningWaiting() {
  const [waiting, setWaiting] = useState(0);
  useEffect(() => {
    const memory = readBridge({ win: window })?.memory;
    if (!memory) return undefined;
    let revision = 0;
    const refresh = () => {
      const request = ++revision;
      void invoke('learning.feed', { status: 'pending' }).then((page) => {
        if (request === revision) setWaiting(page.pendingCount);
      }).catch((error: unknown) => { if (request === revision) reportRendererFailure(error, 'Count items waiting in Learning'); });
    };
    const unsubscribe = memory.onChanged({ listener: refresh });
    refresh();
    return () => { ++revision; unsubscribe(); };
  }, []);
  return waiting;
}
