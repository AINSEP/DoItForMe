import type { protocol as electronProtocol } from 'electron';
import { widgetFrameScheme } from '@difm/contracts';
import type { widgetDocument } from '@difm/views-design/adapters';
import type { ViewFailure } from '@difm/views-design';

export function bindDesktopWidgetFrames(protocol: Pick<typeof electronProtocol, 'handle'>,
  read: (token: string) => Promise<ReturnType<typeof widgetDocument>>, report?: ViewFailure) {
  protocol.handle(widgetFrameScheme, async (request) => {
    const url = new URL(request.url);
    if (url.hostname !== 'frame' || request.method !== 'GET') return new Response(null, { status: 404 });
    try {
      const { html, policy } = await read(url.pathname.slice(1));
      return new Response(html, { headers: {
        'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': policy, 'Cache-Control': 'no-store',
        'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff',
      } });
    } catch (error) {
      report?.({ operation: 'views.frame.read', error });
      return new Response(null, { status: 404 });
    }
  });
}
