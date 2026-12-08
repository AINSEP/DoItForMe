import { followFrameLink } from '../external-link.ts';
import { useT } from '@jini-ai/ui';
import { useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import { pluginPageCommand, type EffectReceipt, type FrameCommandResult, type PluginPageMount } from '../../contracts/plugin-pages.ts';
import { widgetFramePath, widgetFrameScheme, type PluginPageEntry } from '../../contracts/plugin-ui.ts';
import type { ViewsBridge } from '../../contracts/views.ts';
import { PageHeading } from '../shared/PageLayout.tsx';
import { hasBrowserBridge } from '../web/browser-bridge.ts';
import { EffectApproval } from './EffectApproval.tsx';
import { describeError } from './live-data.ts';

const commandMessage = z.strictObject({ number: z.number().int().positive(), command: pluginPageCommand, payload: z.json() });
type OnCommand = (input: z.infer<typeof commandMessage>) => Promise<string | boolean | null>;

function acceptCommand(port: MessagePort, mount: PluginPageMount, run: OnCommand) {
  let pending = 0;
  port.onmessage = ({ data }: MessageEvent<unknown>) => {
    const input = commandMessage.safeParse(data);
    if (!input.success || pending >= 8) return;
    const { number, command, payload } = input.data;
    if (!mount.commands.some(({ id }) => id === command) || JSON.stringify(payload).length > 8_000) {
      port.postMessage({ number, error: 'Unavailable page command.' });
      return;
    }
    pending++;
    void run(input.data).then((value) => port.postMessage({ number, value }),
      (error) => port.postMessage({ number, error: describeError(error, 'The page command failed.') }))
      .finally(() => { pending--; });
  };
}

function connect(frame: HTMLIFrameElement, mount: PluginPageMount, run: OnCommand) {
  let port: MessagePort | undefined;
  const ready = (event: MessageEvent) => {
    if (event.origin !== 'null' || event.source !== frame.contentWindow) return;
    if (followFrameLink(event, mount.token) || port) return;
    if (event.data?.type !== 'difm-page-ready' || event.data?.token !== mount.token) return;
    const channel = new MessageChannel();
    port = channel.port1;
    acceptCommand(port, mount, run);
    frame.contentWindow?.postMessage({ token: mount.token }, '*', [channel.port2]);
  };
  window.addEventListener('message', ready);
  frame.src = hasBrowserBridge(window) ? `${widgetFramePath}${mount.token}` : `${widgetFrameScheme}://frame/${mount.token}`;
  return () => { window.removeEventListener('message', ready); port?.close(); };
}

type Review = { receipt: EffectReceipt; finish: (status: string) => void };

function PluginFrame({ bridge, mount }: { bridge: ViewsBridge; mount: PluginPageMount }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const pending = useRef<Review>(null);
  const active = useRef(false);
  const [review, setReview] = useState<Review>();
  useEffect(() => {
    if (!frame.current) return;
    active.current = true;
    const close = connect(frame.current, mount, async ({ command, payload }) => {
      const result: FrameCommandResult = await bridge.request({ type: 'pluginPageCommand', token: mount.token, command, payload });
      if ('value' in result) return result.value;
      if (!active.current || pending.current) throw new Error('Close the current approval before requesting another action.');
      return new Promise((resolve) => {
        const next: Review = { receipt: result.approval, finish: resolve };
        pending.current = next;
        setReview(next);
      });
    });
    return () => { active.current = false; close(); pending.current?.finish('closed'); pending.current = null; };
  }, [bridge, mount]);
  return <>
    <iframe className="difm-plugin-page" ref={frame} title={mount.title} sandbox="allow-scripts" referrerPolicy="no-referrer" />
    {review && <EffectApproval bridge={bridge} initial={review.receipt} finish={(result) => {
      review.finish(result.status === 'pending' ? 'closed' : result.status);
      pending.current = null;
      setReview(undefined);
    }} />}
  </>;
}

function usePluginMount(bridge: ViewsBridge, route: string, digest: string) {
  const [mount, setMount] = useState<PluginPageMount>();
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    let token: string | undefined;
    const release = (token: string) => void bridge.request({ type: 'pluginPageRelease', token }).catch(() => {});
    void bridge.request({ type: 'pluginPageMount', route }).then((result) => {
      if (!active) { release(result.token); return; }
      token = result.token;
      setMount(result);
    }).catch((problem) => { if (active) setError(describeError(problem, 'Could not open the plugin page.')); });
    return () => { active = false; if (token) release(token); };
  }, [bridge, route, digest]);
  return { mount, error };
}

function MountedPage({ bridge, route, page }: { bridge: ViewsBridge; route: string; page: PluginPageEntry }) {
  const t = useT();
  const { error, mount } = usePluginMount(bridge, route, page.digest ?? '');
  return <>
    <PageHeading title={page.title} />
    {mount ? <PluginFrame bridge={bridge} mount={mount} /> : <p role="status">{error || t('Opening plugin page…')}</p>}
  </>;
}

export function PluginFullPage({ bridge, route, page }: { bridge: ViewsBridge; route: string; page?: PluginPageEntry }) {
  const t = useT();
  return <section className="difm-views-page">
    <a href="#/custom?catalog=1">{t('Back to template catalog')}</a>
    {page && <MountedPage key={page.digest ?? route} bridge={bridge} route={route} page={page} />}
    {!page && <><PageHeading title={t('Plugin page unavailable')} />
      <p role="status">{t('Open the catalog to review access for this plugin page.')}</p></>}
  </section>;
}
