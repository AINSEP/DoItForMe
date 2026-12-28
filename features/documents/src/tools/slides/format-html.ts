import { CommandRefusal } from '@difm/commands';
import { deckGet } from '@difm/contracts';
import type { DeckStore } from '@jini-ai/office/slides';
import { z } from 'zod';
import { formatSlideHtml } from '../../core/slide-html-display.js';
import { command, type CommandCaller, type DesktopRegistry } from '../command.js';
import { plainFailure } from './registry.js';

function openDeck(store: DeckStore, id: string | undefined, caller: CommandCaller) {
  const workspace = caller.chatScope?.workspace;
  const target = id ?? (workspace?.page === 'slides' ? workspace.recordId ?? workspace.recordSlug : undefined);
  if (!target) throw new CommandRefusal('INPUT', 'Open a deck or find its ID with deck.list.');
  try { return store.get({ id: target }); }
  catch (error) { throw plainFailure(error); }
}

export function registerHtmlDisplay(registry: DesktopRegistry, store: DeckStore) {
  registry.register(command({ id: 'deck.format_html', risk: 'read',
    input: deckGet.partial().extend({ slideId: z.uuid() }).strict(), output: z.strictObject({ html: z.string() }),
    description: 'Format a saved slide’s HTML for reading.\nUse when: showing indented source or checking structure without editing the slide.\nDon\'t use when: saving an intentional source edit — use deck.update_slide.\nArguments: slideId from deck.get and optional deck id, defaulting to the active deck.\nReturns: html with display indentation where it fits within the source limit.\nSide effects: None (read-only).\nFails when: the deck or HTML slide is unavailable (INPUT).\nKeywords: format slide source, pretty-print slide HTML. Examples: "Show me the formatted HTML of this slide."',
    apply: ({ id, slideId }, caller) => {
      const content = openDeck(store, id, caller).slides.find((slide) => slide.id === slideId)?.content;
      if (content?.layout !== 'html') throw new CommandRefusal('INPUT', 'Choose an HTML slide.');
      return { html: formatSlideHtml(content.html) };
    },
  }));
}
