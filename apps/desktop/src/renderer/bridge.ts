/** @file Typed access to the preload bridge. Missing (e.g. opened in a plain browser) is not an error. */
import { BRIDGE_GLOBAL, type DifmBridge } from '../contracts/bridge.ts';

import type { StickyWindowBridge } from '../contracts/stickies.ts';
import type { LibraryBridge } from '../contracts/library.ts';
import { createCommandPort } from '../features/command-gate/renderer/index.ts';

export function readBridge({ win }: { win: Window }): DifmBridge | undefined {
  return (win as Window & Partial<Record<typeof BRIDGE_GLOBAL, DifmBridge>>)[BRIDGE_GLOBAL];
}

export const invoke = createCommandPort(async (call) => {
  const commands = readBridge({ win: window })?.commands;
  if (!commands) throw new Error('Workspace commands are unavailable.');
  return commands.invoke(call);
});

/** Browser File objects use the upload transport before the native import command runs. */
export function dropLibraryFiles(library: LibraryBridge, files: File[]) {
  return library.drop({ files });
}

/** Scoped transport for an auxiliary window with no access to the main shell bridge. */
export function readStickyWindow() {
  const bridge = (window as Window & { difmStickyWindow?: StickyWindowBridge }).difmStickyWindow;
  if (!bridge) return;
  return {
    read: bridge.read,
    onChanged: bridge.onChanged,
    save: (input: Parameters<StickyWindowBridge['edit']>[0]) => bridge.edit(input),
    unpin: () => bridge.close(),
  };
}
