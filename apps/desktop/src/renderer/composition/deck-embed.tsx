import { lazy, Suspense, type ComponentProps } from 'react';
import { chatDeckSpec, loadDeckEmbed } from '@difm/documents/react';
import { readBridge } from '../bridge.ts';

// The frozen Views canvas imports this entry. The feature receives only its deck port.
type DeckEmbedProps = Omit<ComponentProps<Awaited<ReturnType<typeof loadDeckEmbed>>['default']>, 'ui' | 'bridge'>;
const Embedded = lazy(async () => {
  const [{ default: Embed }, { documentsUi }] = await Promise.all([loadDeckEmbed(), import('./documents.tsx')]);
  return { default: (props: DeckEmbedProps) => <Embed {...props} ui={documentsUi} bridge={readBridge({ win: window })?.decks} /> };
});

export function DeckEmbed(props: DeckEmbedProps) {
  return <Suspense fallback={null}><Embedded {...props} /></Suspense>;
}

export const chatDeckEntry = {
  ...chatDeckSpec,
  Component: (props: Record<string, unknown>) => <DeckEmbed {...chatDeckSpec.propsSchema.parse(props)} allowUndo />,
};
