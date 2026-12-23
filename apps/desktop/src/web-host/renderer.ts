import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Duplex } from 'node:stream';
import { webBridge } from '../contracts/web-transport.ts';

export const rendererHmrPath = '/__difm_hmr';

export type WebRenderer = {
  document(request: { req: IncomingMessage; res: ServerResponse }): void | Promise<void>;
  assets(req: IncomingMessage, res: ServerResponse): void | Promise<void>;
  close(): Promise<void>;
  hmr?: (req: IncomingMessage, socket: Duplex, head: Buffer) => unknown;
};

export const tokenTag = { tag: 'meta', attrs: { name: webBridge.token, content: '' }, injectTo: 'head' } as const;

export function sendDocument({ res, page, nonce }: { res: ServerResponse; page: string; nonce?: string }) {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Content-Security-Policy', `script-src 'self' 'wasm-unsafe-eval'${nonce ? " 'nonce-" + nonce + "'" : ''}; worker-src 'self' blob:; frame-ancestors 'none'; form-action 'self'`);
  res.end(page);
}
