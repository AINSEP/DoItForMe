import { useMemo } from 'react';
import { useResourceReadings, type ResourceReadingsPorts } from '@jini-ai/ui/resource-monitor';
import type { MemorySnapshot } from '@difm/contracts';
import { invoke } from '../bridge.ts';

const bridge = { getResources: (input: { panelOpen: boolean }) => invoke('diagnostics.memory.get', input) };

export function useAppMemory({ enabled, panelOpen }: { enabled: boolean; panelOpen: boolean }) {
  const ports = useMemo<ResourceReadingsPorts<MemorySnapshot>>(() => ({
    getBridge: () => enabled ? bridge : undefined,
    document,
    setTimer: ({ run, delay }) => window.setTimeout(run, delay),
    clearTimer: ({ id }) => window.clearTimeout(id),
  }), [enabled]);
  return useResourceReadings({ panelOpen, ports });
}
