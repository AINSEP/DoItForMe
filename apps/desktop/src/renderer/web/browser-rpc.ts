import { decode, encode } from '@msgpack/msgpack';
import { webBridge } from '../../contracts/web-transport.ts';
import type { createBrowserEvents } from './browser-events.ts';
import { downloadFile } from './browser-files.ts';

type Request = { channel: string; input?: unknown; files?: File[]; video?: boolean; keepalive?: boolean };

function requestBody({ input, files }: Request) {
  if (!files?.length) return new Uint8Array(encode({ input }, { ignoreUndefined: true }));
  const data = new FormData();
  data.append('request', JSON.stringify({ input }));
  for (const file of files) data.append('file', file);
  return data;
}

async function decodeResponse<T>({ response, video }: { response: Response; video?: boolean }): Promise<T> {
  const type = response.headers.get('Content-Type');
  if (type === webBridge.binaryType) {
    const { error, code, errorId, value } = decode(await response.arrayBuffer()) as { error?: string; code?: string; errorId?: string; value: T };
    if (error) throw Object.assign(new Error(error), { code, errorId });
    return value;
  }
  if (!response.ok) throw new Error('The local Do It For Me connection is unavailable. Reload the page and try again.');
  const name = response.headers.get(webBridge.fileHeader);
  const result = response.headers.get(webBridge.resultHeader);
  if (name && result) {
    downloadFile({ blob: await response.blob(), name: decodeURIComponent(name) });
    return JSON.parse(decodeURIComponent(result)) as T;
  }
  if (video) return await response.blob() as T;
  throw new Error('The local Do It For Me host returned an unexpected response.');
}

export function createBrowserRpc({ token, events }: { token: string; events: ReturnType<typeof createBrowserEvents> }, { request = fetch } = {}) {
  return async <T>(input: Request): Promise<T> => {
    const body = requestBody(input);
    const headers = new Headers({ ...(token && { [webBridge.authHeader]: token }), [webBridge.tabHeader]: await events.tab() });
    if (!(body instanceof FormData)) headers.set('Content-Type', webBridge.binaryType);
    const response = await request(webBridge.rpc + '/' + input.channel, {
      method: 'POST', headers, body, mode: 'same-origin', credentials: 'same-origin', redirect: 'error', cache: 'no-store',
      keepalive: input.keepalive ?? false,
    });
    return decodeResponse<T>({ response, ...(input.video ? { video: true } : {}) });
  };
}

export type BrowserRpc = ReturnType<typeof createBrowserRpc>;
export type BrowserEvents = ReturnType<typeof createBrowserEvents>;
export type BrowserTransport = { call: BrowserRpc; subscribe: BrowserEvents['subscribe'] };
