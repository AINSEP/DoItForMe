import type { protocol as electronProtocol } from 'electron';
import { mcpUiSandboxScheme, mcpUiSandboxUrl } from '../contracts/mcp-ui-sandbox.ts';
import type { RendererTarget } from './renderer-target.ts';

import { mcpUiSandboxDocument, mcpUiSandboxPolicy } from './composition/bridges/extensions-adapters.ts';
export { mcpUiSandboxDocument, mcpUiSandboxPolicy };

export function bindDesktopMcpUiSandbox(protocol: Pick<typeof electronProtocol, 'handle'>, target: RendererTarget) {
  const origin = target.kind === 'url' ? new URL(target.url).origin : 'file://';
  protocol.handle(mcpUiSandboxScheme, (request) => {
    if (request.method !== 'GET' || request.url !== mcpUiSandboxUrl) return new Response(null, { status: 404 });
    return new Response(mcpUiSandboxDocument(origin), { headers: {
      'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': mcpUiSandboxPolicy,
      'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer',
    } });
  });
}
