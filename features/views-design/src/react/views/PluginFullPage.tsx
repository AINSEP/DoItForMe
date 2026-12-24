import { operationError } from '@difm/contracts';
import type { ComponentType } from 'react';
import type { Translate } from '../types.ts';
import type { FrameHost } from './frame-host.ts';
import { useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import { pluginPageCommand, type EffectReceipt, type FrameCommandResult, type PluginPageMount } from '@difm/contracts';
import { type PluginPageEntry } from '@difm/contracts';
import type { ViewRequest, ViewsBridge } from '@difm/contracts';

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
      (error) => port.postMessage({ number, error: operationError({ error, fallback: 'The page command failed.' }) }))
      .finally(() => { pending--; });
  };
}

function connect(frame: HTMLIFrameElement, mount: PluginPageMount, run: OnCommand, host: FrameHost) {
  let port: MessagePort | undefined;
  const ready = (event: MessageEvent) => {
    if (event.origin !== 'null' || event.source !== frame.contentWindow) return;
    if (host.followLink(event, mount.token) || port) return;
    if (event.data?.type !== 'difm-page-ready' || event.data?.token !== mount.token) return;
    const channel = new MessageChannel();
    port = channel.port1;
    acceptCommand(port, mount, run);
    frame.contentWindow?.postMessage({ token: mount.token }, '*', [channel.port2]);
  };
  window.addEventListener('message', ready);
  frame.src = host.url(mount.token);
  return () => { window.removeEventListener('message', ready); port?.close(); };
}

type PluginUi = {
  frames: FrameHost;
  t: Translate;
  mount(route: string): Promise<PluginPageMount>;
  release(token: string): Promise<unknown>;
  run(input: Extract<ViewRequest, { type: 'pluginPageCommand' }>): Promise<FrameCommandResult>;
  EffectApproval: ComponentType<{ bridge: ViewsBridge; initial: EffectReceipt; finish(result: EffectReceipt): void }>;
  PageHeading: ComponentType<{ title: string }>;
  usePluginMount: typeof usePluginMount;
};
type Review = { receipt: EffectReceipt; finish: (status: string) => void };

function PluginFrame({ bridge, mount, ui }: { bridge: ViewsBridge; mount: PluginPageMount; ui: PluginUi }) {
  const { EffectApproval, frames, run } = ui;
  const frame = useRef<HTMLIFrameElement>(null);
  const pending = useRef<Review>(null);
  const active = useRef(false);
  const [review, setReview] = useState<Review>();
  useEffect(() => {
    if (!frame.current) return;
    active.current = true;
    const close = connect(frame.current, mount, async ({ command, payload }) => {
      const result: FrameCommandResult = await run({ type: 'pluginPageCommand', token: mount.token, command, payload });
      if ('value' in result) return result.value;
      if (!active.current || pending.current) throw new Error('Close the current approval before requesting another action.');
      return new Promise((resolve) => {
        const next: Review = { receipt: result.approval, finish: resolve };
        pending.current = next;
        setReview(next);
      });
    }, frames);
    return () => { active.current = false; close(); pending.current?.finish('closed'); pending.current = null; };
  }, [mount, frames, run]);
  return <>
    <iframe className="difm-plugin-page" ref={frame} title={mount.title} sandbox="allow-scripts" referrerPolicy="no-referrer" />
    {review && <EffectApproval bridge={bridge} initial={review.receipt} finish={(result) => {
      review.finish(result.status === 'pending' ? 'closed' : result.status);
      pending.current = null;
      setReview(undefined);
    }} />}
  </>;
}

export function usePluginMount({ mount: open, release: close, reportRelease }: Pick<PluginUi, 'mount' | 'release'> & Pick<FrameHost, 'reportRelease'>, route: string, digest: string) {
  const [mount, setMount] = useState<PluginPageMount>();
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    let token: string | undefined;
    const release = (token: string) => void close(token).catch(reportRelease);
    void open(route).then((result) => {
      if (!active) { release(result.token); return; }
      token = result.token;
      setMount(result);
    }).catch((problem) => { if (active) setError(operationError({ error: problem, fallback: 'Could not open the plugin page.' })); });
    return () => { active = false; if (token) release(token); };
  }, [open, close, reportRelease, route, digest, attempt]);
  const retry = () => { setError(''); setAttempt((count) => count + 1); };
  return { mount, error, retry };
}

function MountedPage({ bridge, route, page, ui }: { bridge: ViewsBridge; route: string; page: PluginPageEntry; ui: PluginUi }) {
  const { t, PageHeading } = ui;
  const { error, mount, retry } = ui.usePluginMount({ ...ui, reportRelease: ui.frames.reportRelease }, route, page.digest ?? '');
  return <>
    <PageHeading title={page.title} />
    {mount ? <PluginFrame ui={ui} bridge={bridge} mount={mount} /> : <p role="status">{t(error || 'Opening plugin page…')}</p>}
    {!mount && error && <button type="button" className="difm-button" onClick={retry}>{t('Retry')}</button>}
  </>;
}

export function PluginFullPage({ bridge, route, page, ui }: { bridge: ViewsBridge; route: string; page?: PluginPageEntry; ui: PluginUi }) {
  const { t, PageHeading } = ui;
  return <section className="difm-views-page">
    <a href="#/custom?catalog=1">{t('Back to template catalog')}</a>
    {page && <MountedPage ui={ui} key={page.digest ?? route} bridge={bridge} route={route} page={page} />}
    {!page && <><PageHeading title={t('Plugin page unavailable')} />
      <p role="status">{t('Open the catalog to review access for this plugin page.')}</p></>}
  </section>;
}
