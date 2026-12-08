import { lazy, Suspense, type ComponentProps } from 'react';
import { chatDeckSpec, loadDeckEmbed } from '@difm/documents/react';
import { readBridge } from '../bridge.ts';
import { documentsUi } from './documents.tsx';

// The frozen Views canvas imports this entry. The feature receives only its deck port.
const Embedded = lazy(loadDeckEmbed);
export function DeckEmbed(props: Omit<ComponentProps<typeof Embedded>, 'ui' | 'bridge'>) {
  return <Suspense fallback={null}><Embedded {...props} ui={documentsUi} bridge={readBridge({ win: window })?.decks} /></Suspense>;
}

export const chatDeckEntry = {
  ...chatDeckSpec,
  Component: (props: Record<string, unknown>) => <DeckEmbed {...chatDeckSpec.propsSchema.parse(props)} allowUndo />,
};
