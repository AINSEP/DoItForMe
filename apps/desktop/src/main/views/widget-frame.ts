import { createHash, randomUUID } from 'node:crypto';
import type { protocol as electronProtocol } from 'electron';
import { widgetFrameScheme } from '../../contracts/plugin-ui.ts';
import type { ViewRequest } from '../../contracts/views.ts';

type WidgetTarget = Extract<ViewRequest, { type: 'widgetMount' }>;
type Mount<Target> = { target: Target; digest: string; until: number };

function bootstrap(token: string) {
  return `(() => {
    const token = ${JSON.stringify(token)};
    const listeners = new Set();
    let port;
    let latest;
    window.difmWidget = Object.freeze({
      subscribe(listener) { listeners.add(listener); if (latest) listener(latest); return () => listeners.delete(listener); },
      emit(event, payload) { port?.postMessage({ event, payload }); },
    });
    function connect(message) {
      if (message.source !== parent || message.data?.token !== token || message.ports.length !== 1) return;
      window.removeEventListener('message', connect);
      port = message.ports[0];
      port.onmessage = ({ data }) => { latest = data; for (const listener of listeners) listener(data); };
    }
    window.addEventListener('message', connect);
    parent.postMessage({ type: 'difm-widget-ready', token }, '*');
  })();`;
}

function frameLinks(token: string) {
  return `(() => {
    function follow(event) {
      if (!event.isTrusted || (event.type === 'auxclick' && event.button !== 1)) return;
      const anchor = event.target.closest?.('a[href]');
      const url = anchor?.getAttribute('href');
      if (!url || url.startsWith('#')) return;
      event.preventDefault();
      parent.postMessage({ type: 'difm-frame-link', token: ${JSON.stringify(token)}, url }, '*');
    }
    document.addEventListener('click', follow, true);
    document.addEventListener('auxclick', follow, true);
  })();`;
}

export function frameDocument(token: string, bootstrapCode: string, script: string) {
  const code = `${frameLinks(token)}
${bootstrapCode}\n${script.replace(/<\/script/giu, '<\\/script')}`;
  const hash = createHash('sha256').update(code).digest('base64');
  return {
    html: `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><div id="root"></div><script>${code}</script></html>`,
    policy: `sandbox allow-scripts; default-src 'none'; script-src 'sha256-${hash}'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'`,
  };
}

export const widgetDocument = (token: string, script: string) => frameDocument(token, bootstrap(token), script);

export function createWidgetMounts<Target = WidgetTarget>() {
  const mounts = new Map<string, Mount<Target>>();
  const add = (target: Target, digest: string) => {
    for (const [id, mount] of mounts) if (mount.until <= Date.now()) mounts.delete(id);
    if (mounts.size >= 512) mounts.delete(mounts.keys().next().value!);
    const token = randomUUID();
    mounts.set(token, { target, digest, until: Date.now() + 12 * 60 * 60_000 });
    return token;
  };
  const get = (token: string) => {
    const mount = mounts.get(token);
    if (!mount || mount.until <= Date.now()) throw new Error('This widget mount has expired.');
    return mount;
  };
  const release = (token: string) => {
    mounts.delete(token);
    return { complete: true as const };
  };
  const revoke = (matches: (target: Target) => boolean) => {
    for (const [token, { target }] of mounts) if (matches(target)) mounts.delete(token);
  };
  return { add, get, release, revoke, has: (token: string) => mounts.has(token) };
}

export function bindDesktopWidgetFrames(protocol: Pick<typeof electronProtocol, 'handle'>,
  read: (token: string) => Promise<ReturnType<typeof widgetDocument>>) {
  protocol.handle(widgetFrameScheme, async (request) => {
    const url = new URL(request.url);
    if (url.hostname !== 'frame' || request.method !== 'GET') return new Response(null, { status: 404 });
    try {
      const { html, policy } = await read(url.pathname.slice(1));
      return new Response(html, { headers: {
        'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': policy, 'Cache-Control': 'no-store',
        'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff',
      } });
    } catch { return new Response(null, { status: 404 }); }
  });
}
