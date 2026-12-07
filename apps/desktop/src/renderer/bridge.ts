/** @file Typed access to the preload bridge. Missing (e.g. opened in a plain browser) is not an error. */
import { BRIDGE_GLOBAL, type DifmBridge } from '../contracts/bridge.ts';

import { viewRevisionChanged } from '@difm/contracts';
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

export function vaultSecretActions(bridge: NonNullable<DifmBridge['secrets']>) {
  return { list: bridge.list, runCreate: bridge.create, runRotate: bridge.rotate, runDelete: bridge.delete };
}

export function vaultKeyActions(bridge: DifmBridge | undefined) {
  const apiKeys = bridge?.apiKeys;
  return { apiKeys, openLink: bridge?.chat.openPublicLink, runOpen: apiKeys?.open };
}

export function vaultLoginActions(bridge: NonNullable<DifmBridge['logins']>) {
  return {
    run: bridge.request,
    onChanged: bridge.subscribe,
    copyText: (value: string) => navigator.clipboard.writeText(value),
    saveCsv: async () => {
      const { csv } = await bridge.request({ action: 'export' });
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'doitforme-passwords.csv';
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
  };
}

/** Renderer adapter for Chat's non-command event and stream channels. */
export function bindChatDelivery(bridge: DifmBridge['chat']) {
  return {
    ipc: bridge.agUiIpc && {
      open: bridge.agUiIpc.start,
      close: bridge.agUiIpc.detach,
      listen: bridge.agUiIpc.onEvent,
    },
    readHttp: bridge.agUiHttp,
    cancel: bridge.stop,
    viewChanged: (revision: unknown) => window.dispatchEvent(new CustomEvent(viewRevisionChanged, { detail: revision })),
  };
}

/** Memory's checked mutation channel projects onto the Memory command catalog in both hosts. */
export const bindMemoryMutation = (bridge: NonNullable<DifmBridge['memory']>) => (input: import('@difm/contracts').MemoryMutation) => bridge.mutate(input);
