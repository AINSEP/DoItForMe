import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { ToolInputError, type ToolRegistration } from '@jini-ai/core';
import { API_KEY_CHANNELS, apiKeyRequest, openKeysToolId } from '../contracts/api-keys.ts';
import type { bindApiKeys } from './api-keys.ts';

export function registerApiKeysIpc({ ipcMain, assertSender, request }: {
  ipcMain: Pick<IpcMain, 'handle'>; assertSender: (input: { event: IpcMainInvokeEvent }) => void;
  request: ReturnType<typeof bindApiKeys>;
}) {
  ipcMain.handle(API_KEY_CHANNELS.request, async (event, input: unknown) => {
    assertSender({ event });
    try { return await request(apiKeyRequest.parse(input)); }
    catch { throw new Error('Could not complete the API key request.'); }
  });
}

export function buildOpenKeysTool({ open }: { open: () => void }): ToolRegistration {
  return {
    descriptor: {
      id: openKeysToolId, readOnly: true,
      description: 'Open the Add your API keys dialog for the user. The user enters keys directly. This command takes no input and returns no credential data.',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    },
    policy: { authorize: ({ principal }) => principal.id === 'desktop-operator' ? 'allow' : 'deny' },
    handler: async ({ input }) => {
      if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).length) {
        throw new ToolInputError({ message: 'Open the dialog without arguments.' });
      }
      open();
      return { opened: true };
    },
  };
}
