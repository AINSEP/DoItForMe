import { useMemo } from 'react';
import type { DesignBridge } from '@difm/contracts';
import { useBoard as useBoardRead, useBoardList as useBoardsRead } from '@difm/views-design/react';
import { requestDesignEffect } from './command-effects.ts';

function useDesignReads(bridge: DesignBridge) {
  return useMemo(() => ({
    list: () => requestDesignEffect(bridge, { type: 'board-list' }),
    get: (id: string) => requestDesignEffect(bridge, { type: 'board-get', id }),
    onChanged: (input: Parameters<DesignBridge['onChanged']>[0]) => bridge.onChanged(input),
  }), [bridge]);
}

export function useBoard(bridge: DesignBridge, id: string) {
  return useBoardRead(useDesignReads(bridge), id);
}

export function useBoardList(bridge: DesignBridge) {
  return useBoardsRead(useDesignReads(bridge));
}
