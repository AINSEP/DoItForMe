import { operationError } from '@difm/contracts';
import type { Translate } from '../types.ts';
import type { FrameHost } from './frame-host.ts';
import { useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import { type WidgetMount } from '@difm/contracts';
import { viewCatalog, viewKey } from '@difm/contracts';
import type { PersistedView, ViewJson, ViewNode, ViewRequest, ViewsBridge } from '@difm/contracts';
import { matchesData } from '@difm/contracts';

type Props = PersistedView['params'];
type Context = 'chat' | 'page';
type Target = { id: string; revision: number; node: string; context: Context };
const widgetMessage = z.strictObject({ event: viewKey, payload: z.json() });

type WidgetUi = {
  frames: FrameHost;
  t: Translate;
  mount(input: Extract<ViewRequest, { type: 'widgetMount' }>): Promise<WidgetMount>;
  release(token: string): Promise<unknown>;
  event(input: Extract<ViewRequest, { type: 'widgetEvent' }>): Promise<unknown>;
  useWidgetMount: typeof useWidgetMount;
};
export function useWidgetMount(bridge: Pick<ViewsBridge, 'onChanged'>, { mount: open, release: close, frames: { reportRelease } }: WidgetUi, { id, revision, node, context }: Target) {
  const [mount, setMount] = useState<WidgetMount>();
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    let latest = 0;
    let token: string | undefined;
    const release = (previous: string) => { void close(previous).catch(reportRelease); };
    const read = () => {
      const request = ++latest;
      if (token) release(token);
      token = undefined;
      setMount(undefined);
      void open({ type: 'widgetMount', id, revision, node, context }).then((result) => {
        if (!active || request !== latest) { release(result.token); return; }
        token = result.token;
        setMount(result);
        setError('');
      }).catch((problem: unknown) => {
        if (active && request === latest) setError(operationError({ error: problem, fallback: 'Could not open the widget.' }));
      });
    };
    const off = bridge.onChanged({ listener: read });
    read();
    return () => { active = false; off(); if (token) release(token); };
  }, [bridge, open, close, reportRelease, id, revision, node, context]);
  return { mount, error };
}

type WidgetData = { props: Props; bindings: Props };
type OnWidgetEvent = (event: string, payload: ViewJson) => void;

function connectFrame(frame: HTMLIFrameElement, mount: WidgetMount, receive: OnWidgetEvent, onConnect: (port: MessagePort) => void, host: FrameHost) {
  let port: MessagePort | undefined;
  const ready = (message: MessageEvent) => {
    if (message.source !== frame.contentWindow || message.origin !== 'null') return;
    if (host.followLink(message, mount.token) || port) return;
    if (message.data?.type !== 'difm-widget-ready' || message.data?.token !== mount.token) return;
    const channel = new MessageChannel();
    port = channel.port1;
    port.onmessage = ({ data }) => {
      const parsed = widgetMessage.safeParse(data);
      if (!parsed.success) return;
      const { event, payload } = parsed.data;
      const schema = mount.events[event]?.payload;
      if (schema && matchesData(schema, payload)) receive(event, payload);
    };
    frame.contentWindow?.postMessage({ token: mount.token }, '*', [channel.port2]);
    onConnect(port);
  };
  window.addEventListener('message', ready);
  return () => { port?.close(); window.removeEventListener('message', ready); };
}

function WidgetFrame({ mount, data, onEvent, host }: { mount: WidgetMount; data: WidgetData; onEvent: OnWidgetEvent; host: FrameHost }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const connection = useRef<MessagePort>(null);
  const current = useRef({ data, onEvent });
  useEffect(() => {
    current.current = { data, onEvent };
    connection.current?.postMessage(data);
  }, [data, onEvent]);
  const url = host.url(mount.token);
  useEffect(() => {
    if (!frame.current) return;
    let unwatch: (() => void) | undefined;
    const close = connectFrame(frame.current, mount, (event, payload) => current.current.onEvent(event, payload), (port) => {
      connection.current = port;
      unwatch = host.theme(port);
      port.postMessage(current.current.data);
    }, host);
    return () => { unwatch?.(); close(); connection.current = null; };
  }, [mount, host]);
  return <iframe ref={frame} className="difm-plugin-widget" title={mount.title} sandbox="allow-scripts" referrerPolicy="no-referrer" src={url} />;
}

export function PluginWidget({ bridge, target, node, bindings, preview, report, ui }: {
  bridge: ViewsBridge; target: Target; node: ViewNode; bindings: Props; preview: boolean; report: (message: string) => void; ui: WidgetUi;
}) {
  const { t } = ui;
  const { mount, error } = ui.useWidgetMount(bridge, ui, target);
  const { widget, config, events } = viewCatalog.Widget.parse(node.props);
  if (!mount) return <div className="difm-view-card" role="status"><strong>{widget}</strong><p>{error || t('Opening widget…')}</p></div>;
  const projected = Object.fromEntries(Object.entries(bindings).filter(([slot, value]) =>
    Object.hasOwn(mount.bindingSlots, slot) && matchesData(mount.bindingSlots[slot]!, value)));
  const onEvent: OnWidgetEvent = (event, payload) => {
    if (!events || !Object.hasOwn(events, event)) return;
    if (preview) { report('Widget event simulated in preview.'); return; }
    void ui.event({ type: 'widgetEvent', ...target, token: mount.token, event, payload })
      .catch((problem: unknown) => report(operationError({ error: problem, fallback: 'Could not apply the widget event.' })));
  };
  return <WidgetFrame host={ui.frames} key={mount.token} mount={mount} data={{ props: config, bindings: projected }} onEvent={onEvent} />;
}
