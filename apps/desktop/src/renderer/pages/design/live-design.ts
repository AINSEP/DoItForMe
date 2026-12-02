import { useCallback, useEffect, useState } from 'react';
import type { BoardSummary, DesignBoard, DesignBridge } from '../../../contracts/design.ts';

export function designError(error: unknown, fallback: string) {
  return error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': (?:Error|ZodError): /u, '') : fallback;
}

function useDesignRead<T>(bridge: DesignBridge, read: (bridge: DesignBridge) => Promise<T>, fallback: string) {
  const [state, setState] = useState<{ value?: T; error: string }>({ error: '' });
  useEffect(() => {
    let active = true;
    let sequence = 0;
    const refresh = () => {
      const request = ++sequence;
      void read(bridge).then((value) => {
        if (active && request === sequence) setState({ value, error: '' });
      }).catch((error: unknown) => {
        if (active && request === sequence) setState((previous) => ({ ...previous, error: designError(error, fallback) }));
      });
    };
    const off = bridge.onChanged({ listener: refresh });
    refresh();
    return () => { active = false; off(); };
  }, [bridge, read, fallback]);
  return state;
}

export function useBoardList(bridge: DesignBridge) {
  const read = useCallback((port: DesignBridge) => port.request({ type: 'board-list' }), []);
  return useDesignRead<BoardSummary[]>(bridge, read, 'Could not load design boards.');
}

export function useBoard(bridge: DesignBridge, id: string) {
  const read = useCallback((port: DesignBridge) => port.request({ type: 'board-get', id }), [id]);
  return useDesignRead<DesignBoard>(bridge, read, 'Could not load this board.');
}
