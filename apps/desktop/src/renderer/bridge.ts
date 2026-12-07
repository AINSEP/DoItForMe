/** @file Typed access to the preload bridge. Missing (e.g. opened in a plain browser) is not an error. */
import { BRIDGE_GLOBAL, type DifmBridge } from '../contracts/bridge.ts';

import type { LibraryBridge } from '../contracts/library.ts';
import type { NotesBridge } from '../contracts/notes.ts';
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

/** Read legacy notes images that have no Library thumbnail. */
export function readLegacyNoteImage({ bridge, id }: { bridge: Pick<NotesBridge, 'image'>; id: string }) {
  return bridge.image({ id });
}

export function libraryViewActions(library: LibraryBridge) {
  return {
    run: library.request.bind(library) as LibraryBridge['request'],
    upload: (files: File[]) => dropLibraryFiles(library, files),
  };
}
