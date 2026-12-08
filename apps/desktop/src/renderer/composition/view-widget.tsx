import { useT } from '@jini-ai/ui';
import { useMemo, type ComponentProps } from 'react';
import { PluginWidget as Widget, useWidgetMount } from '@difm/views-design/react';
import { requestViewEffect } from './command-effects.ts';
import { frames } from './view-frame-host.ts';

export function PluginWidget(props: Omit<ComponentProps<typeof Widget>, 'ui'>) {
  const t = useT();
  const { bridge } = props;
  const operations = useMemo<Omit<ComponentProps<typeof Widget>['ui'], 't'>>(() => ({
    frames, useWidgetMount,
    mount: (input) => requestViewEffect(bridge, input),
    release: (token) => requestViewEffect(bridge, { type: 'widgetRelease', token }),
    event: (input) => requestViewEffect(bridge, input),
  }), [bridge]);
  return <Widget {...props} ui={{ ...operations, t }} />;
}
