import { openRoute } from '@difm/contracts/route-location';
import { useT } from '@jini-ai/ui';
import { z } from 'zod/v3';
import { editableViewComponentId, type ViewRequest, type ViewsBridge } from '@difm/contracts';
import { useMemo, type ComponentProps } from 'react';
import { ChatView, CustomPage as Custom, PluginFullPage as FullPage,
  usePluginMount, useVisible } from '@difm/views-design/react';
import { readBridge } from '../bridge.ts';
import { requestViewEffect } from './command-effects.ts';
import { EmptyState, PageHeading } from '../shared/PageLayout.tsx';
import { usePageHash } from '../shared/page-hash.ts';
import { IconButton } from '../shared/IconButton.tsx';
import { ViewCanvas } from './view-canvas.tsx';
import { frames } from './view-frame-host.ts';
import { PageDialog } from './view-controls.tsx';
import { useView } from './view-queries.ts';
import { EffectApproval, ImportPage, PluginPageAccess } from './views-design.tsx';

const propsSchema = z.object({ viewId: z.string().uuid(), title: z.string(), preview: z.boolean().optional() });

function requireChatView(bridge: ViewsBridge | undefined, request: Extract<ViewRequest, { type: 'save' | 'undo' | 'pin' }>) {
  return bridge ? requestViewEffect(bridge, request) : Promise.reject(new Error('Views are unavailable.'));
}

function ChatViewSlot(props: z.infer<typeof propsSchema>) {
  const bridge = readBridge({ win: window })?.views;
  const t = useT();
  return <ChatView {...props} bridge={bridge} ui={{
    t, ViewCanvas, useView, useVisible,
    save: (target) => requireChatView(bridge, { type: 'save', ...target }),
    undo: (target) => requireChatView(bridge, { type: 'undo', ...target }),
    pin: (target) => requireChatView(bridge, { type: 'pin', ...target }),
  }} />;
}

export const chatViewEntry = {
  id: editableViewComponentId, provider: 'desktop', capabilities: ['editable views'], propsSchema,
  Component: (props: Record<string, unknown>) => <ChatViewSlot {...propsSchema.parse(props)} />,
};

export function CustomPage(props: Omit<ComponentProps<typeof Custom>, 'ui'>) {
  const t = useT();
  const hash = usePageHash();
  const { bridge } = props;
  const review = useMemo(() => (contribution: string) => requestViewEffect(bridge, { type: 'templateReview', contribution }), [bridge]);
  return <Custom {...props} ui={{ t, route: new URLSearchParams(hash.split('?')[1]), PageHeading, EmptyState, ViewCanvas,
    ImportPage, PluginPageAccess, PageDialog, IconButton, review, change: (input) => requestViewEffect(props.bridge, input),
    create: (draft) => requestViewEffect(props.bridge, { type: 'create', draft }),
    install: (token) => requestViewEffect(props.bridge, { type: 'templateInstall', token }),
    navigate: (hash) => { openRoute(hash); },
  }} />;
}

export function PluginFullPage(props: Omit<ComponentProps<typeof FullPage>, 'ui'>) {
  const t = useT();
  const { bridge } = props;
  const operations = useMemo<Omit<ComponentProps<typeof FullPage>['ui'], 't'>>(() => ({
    frames, EffectApproval, PageHeading, usePluginMount,
    mount: (route) => requestViewEffect(bridge, { type: 'pluginPageMount', route }),
    release: (token) => requestViewEffect(bridge, { type: 'pluginPageRelease', token }),
    run: (input) => requestViewEffect(bridge, input),
  }), [bridge]);
  return <FullPage {...props} ui={{ ...operations, t }} />;
}
