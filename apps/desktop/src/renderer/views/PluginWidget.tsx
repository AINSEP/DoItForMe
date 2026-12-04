import { followFrameLink } from '../external-link.ts';
import { useT } from '@jini-ai/ui';
import { useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import { widgetFramePath, widgetFrameScheme, type WidgetMount } from '../../contracts/plugin-ui.ts';
import { viewCatalog, viewKey } from '../../contracts/view-catalog.ts';
import type { PersistedView, ViewJson, ViewNode, ViewsBridge } from '../../contracts/views.ts';
import { matchesData } from '../../contracts/widget-data.ts';
import { hasBrowserBridge } from '../web/browser-bridge.ts';
import { describeError } from './live-data.ts';

type Props = PersistedView['params'];
type Context = 'chat' | 'page';
type Target = { id: string; revision: number; node: string; context: Context };
const widgetMessage = z.strictObject({ event: viewKey, payload: z.json() });

function useMount(bridge: ViewsBridge, { id, revision, node, context }: Target) {
  const [mount, setMount] = useState<WidgetMount>();
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    let latest = 0;
    let token: string | undefined;
    const release = (previous: string) => { void bridge.request({ type: 'widgetRelease', token: previous }).catch(() => {}); };
    const read = () => {
      const request = ++latest;
      if (token) release(token);
      token = undefined;
      setMount(undefined);
      void bridge.request({ type: 'widgetMount', id, revision, node, context }).then((result) => {
        if (!active || request !== latest) { release(result.token); return; }
        token = result.token;
        setMount(result);
        setError('');
      }).catch((problem: unknown) => {
        if (active && request === latest) setError(describeError(problem, 'Could not open the widget.'));
      });
    };
    const off = bridge.onChanged({ listener: read });
    read();
    return () => { active = false; off(); if (token) release(token); };
  }, [bridge, id, revision, node, context]);
  return { mount, error };
}

type WidgetData = { props: Props; bindings: Props };
type OnWidgetEvent = (event: string, payload: ViewJson) => void;

function connectFrame(frame: HTMLIFrameElement, mount: WidgetMount, receive: OnWidgetEvent, onConnect: (port: MessagePort) => void) {
  let port: MessagePort | undefined;
  const ready = (message: MessageEvent) => {
    if (message.source !== frame.contentWindow || message.origin !== 'null') return;
    if (followFrameLink(message, mount.token) || port) return;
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

function WidgetFrame({ mount, data, onEvent }: { mount: WidgetMount; data: WidgetData; onEvent: OnWidgetEvent }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const connection = useRef<MessagePort>(null);
  const current = useRef({ data, onEvent });
  useEffect(() => {
    current.current = { data, onEvent };
    connection.current?.postMessage(data);
  }, [data, onEvent]);
  const url = hasBrowserBridge(window) ? `${widgetFramePath}${mount.token}` : `${widgetFrameScheme}://frame/${mount.token}`;
  useEffect(() => {
    if (!frame.current) return;
    const close = connectFrame(frame.current, mount, (event, payload) => current.current.onEvent(event, payload), (port) => {
      connection.current = port;
      port.postMessage(current.current.data);
    });
    return () => { close(); connection.current = null; };
  }, [mount]);
  return <iframe ref={frame} className="difm-plugin-widget" title={mount.title} sandbox="allow-scripts" referrerPolicy="no-referrer" src={url} />;
}

export function PluginWidget({ bridge, target, node, bindings, preview, report }: {
  bridge: ViewsBridge; target: Target; node: ViewNode; bindings: Props; preview: boolean; report: (message: string) => void;
}) {
  const t = useT();
  const { mount, error } = useMount(bridge, target);
  const { widget, config, events } = viewCatalog.Widget.parse(node.props);
  if (!mount) return <div className="difm-view-card" role="status"><strong>{widget}</strong><p>{error || t('Opening widget…')}</p></div>;
  const projected = Object.fromEntries(Object.entries(bindings).filter(([slot, value]) =>
    Object.hasOwn(mount.bindingSlots, slot) && matchesData(mount.bindingSlots[slot]!, value)));
  const onEvent: OnWidgetEvent = (event, payload) => {
    if (!events || !Object.hasOwn(events, event)) return;
    if (preview) { report('Widget event simulated in preview.'); return; }
    void bridge.request({ type: 'widgetEvent', ...target, token: mount.token, event, payload })
      .catch((problem: unknown) => report(describeError(problem, 'Could not apply the widget event.')));
  };
  return <WidgetFrame key={mount.token} mount={mount} data={{ props: config, bindings: projected }} onEvent={onEvent} />;
}
