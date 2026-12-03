import { useSyncExternalStore } from 'react';
import type { DesignAsset, DesignScreen } from '../../../contracts/design.ts';

/** Excalidraw renders embeddables on its own schedule, so screen frames read the latest board data from here. */
let screens = new Map<string, DesignScreen>();
let assets = new Map<string, string>();
const listeners = new Set<() => void>();

export function publishBoardData(next: readonly DesignScreen[], nextAssets: readonly DesignAsset[]) {
  screens = new Map(next.map((screen) => [screen.id, screen]));
  assets = new Map(nextAssets.map(({ id, dataUrl }) => [id, dataUrl]));
  for (const listener of listeners) listener();
}

const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

export function useScreen(id: string) {
  return useSyncExternalStore(subscribe, () => screens.get(id));
}

export function useAssets() {
  return useSyncExternalStore(subscribe, () => assets);
}

export const isScreenId = (id: string) => screens.has(id);
