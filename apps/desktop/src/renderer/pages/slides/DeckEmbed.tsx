import { lazy, Suspense, type ComponentProps } from 'react';
import { z } from 'zod/v3';
import { chatDeckComponentId } from '@difm/contracts';
import { loadDeckEmbed } from '@difm/documents/react';
import { readBridge } from '../../bridge.ts';
import { documentsUi } from '../../composition/documents.tsx';

// The frozen Views canvas imports this entry. The feature receives only its deck port.
const Embedded = lazy(loadDeckEmbed);
export function DeckEmbed(props: Omit<ComponentProps<typeof Embedded>, 'ui' | 'bridge'>) {
  return <Suspense fallback={null}><Embedded {...props} ui={documentsUi} bridge={readBridge({ win: window })?.decks} /></Suspense>;
}

const propsSchema = z.object({ deckId: z.string().uuid(), title: z.string() });
export const chatDeckEntry = {
  id: chatDeckComponentId, provider: 'desktop', capabilities: ['slide decks'], propsSchema,
  Component: (props: Record<string, unknown>) => <DeckEmbed {...propsSchema.parse(props)} allowUndo />,
};
