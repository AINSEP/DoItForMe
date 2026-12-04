import { buildIsolatedSandboxProxyHtml } from '@jini-ai/ui/mcp-ui';
import type { protocol as electronProtocol } from 'electron';
import { mcpUiSandboxScheme, mcpUiSandboxUrl } from '../contracts/mcp-ui-sandbox.ts';
import type { RendererTarget } from './renderer-target.ts';

export function mcpUiSandboxDocument(hostOrigin: string) {
  const html = buildIsolatedSandboxProxyHtml({ hostOrigin });
  return hostOrigin === 'file://' ? fileProxy(html) : html;
}

function fileProxy(html: string) {
  // Chromium represents local file senders as an opaque origin in some configurations.
  // The parent window identity is still checked in the Jini proxy.
  return html.replace('event.origin === hostOrigin', '(event.origin === hostOrigin || event.origin === "null")')
    .replace('params: {} }, hostOrigin)', 'params: {} }, "*")');
}

export const mcpUiSandboxPolicy = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; base-uri 'none'; form-action 'none'";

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
