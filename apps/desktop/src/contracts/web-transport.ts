export const webBridge = {
  rpc: '/__difm/rpc',
  events: '/__difm/events',
  token: 'difm-local-token',
  authHeader: 'x-difm-token',
  tabHeader: 'x-difm-tab',
  fileHeader: 'x-difm-file',
  resultHeader: 'x-difm-result',
  binaryType: 'application/msgpack',
  socketProtocol: 'difm.',
} as const;

export type BrowserAction =
  | { type: 'confirm'; title?: string; message: string; detail?: string; accept: string; presentation?: 'dialog' }
  | { type: 'notify'; id: string; title: string; body?: string };

export type BrowserEvent =
  | { kind: 'ready'; tab: string }
  | { kind: 'event'; channel: string; args: unknown[] }
  | { kind: 'action'; id: string; action: BrowserAction }
  | { kind: 'cancel-action'; id: string };

export type BrowserReply =
  | { kind: 'answer'; id: string; accepted: boolean }
  | { kind: 'notification-click'; id: string };
