import { useCallback, useEffect, useState } from 'react';
import type { BoardSummary, DesignBoard, DesignBridge } from '@difm/contracts';

import { designError } from '../../core/errors.ts';
export { designError };

export type DesignReads = {
  list(): Promise<BoardSummary[]>;
  get(id: string): Promise<DesignBoard>;
  onChanged: DesignBridge['onChanged'];
};

function useDesignRead<T>(subscribe: DesignBridge['onChanged'], read: () => Promise<T>, fallback: string) {
  const [state, setState] = useState<{ value?: T; error: string }>({ error: '' });
  useEffect(() => {
    let active = true;
    let sequence = 0;
    const refresh = () => {
      const request = ++sequence;
      void read().then((value) => {
        if (active && request === sequence) setState({ value, error: '' });
      }).catch((error: unknown) => {
        if (active && request === sequence) setState((previous) => ({ ...previous, error: designError(error, fallback) }));
      });
    };
    const off = subscribe({ listener: refresh });
    refresh();
    return () => { active = false; off(); };
  }, [subscribe, read, fallback]);
  return state;
}

export function useBoardList(ports: DesignReads) {
  const read = useCallback(() => ports.list(), [ports]);
  return useDesignRead<BoardSummary[]>(ports.onChanged, read, 'Could not load design boards.');
}

export function useBoard(ports: DesignReads, id: string) {
  const read = useCallback(() => ports.get(id), [ports, id]);
  return useDesignRead<DesignBoard>(ports.onChanged, read, 'Could not load this board.');
}
