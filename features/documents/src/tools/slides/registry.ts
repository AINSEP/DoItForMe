import { CommandRefusal } from '@difm/commands';
import { deckAddSlide, deckCreate, deckMoveTo, deckPreview, deckUpdateSlide, libraryRefs } from '@difm/contracts';
import type { DeckStore, SlideAssets, SlideReferenceKind } from '@jini-ai/office/slides';
// The slides entry does not export its own error class; the storage entry does.
import { OfficeError } from '@jini-ai/office/storage';
import type { CommandCaller as EngineCaller, SlideTool, SlideToolRegistry } from '@jini-ai/office/slides/tools';
import type { z } from 'zod';
import { command, type CommandCaller, type DesktopRegistry } from '../command.js';

export type CheckedSlideAssets = SlideAssets & Required<Pick<SlideAssets, 'authorize'>>;
type Guard = (input: unknown, caller: CommandCaller) => void;

// These codes describe what the caller asked for. The rest are failures of the app.
const inputCodes = new Set(['not-found', 'invalid-data', 'invalid-range', 'stale-revision', 'missing-capability']);
const appMessages: Record<string, string> = {
  'The host has not provided a structured slide renderer.': 'Structured slide export requires an open Do It For Me chat.',
};

/** The engine's error, as the plain message and code this app gives the person and the assistant. */
export function plainFailure(error: unknown) {
  if (!(error instanceof OfficeError)) return error;
  // A failed or cancelled render carries the reason worth showing.
  if ((error.code === 'io-failed' || error.code === 'cancelled') && error.cause) return error.cause;
  const message = appMessages[error.message] ?? error.message;
  // A save that lost a race has never been an input error.
  if (!inputCodes.has(error.code) || message.startsWith('This deck changed.')) return new Error(message);
  return new CommandRefusal('INPUT', message);
}

// The engine's schemas have no 60-slide limit and accept a chart style this app does not draw.
const inputs: Record<string, z.ZodType> = {
  'deck.create': deckCreate, 'deck.add_slide': deckAddSlide, 'deck.update_slide': deckUpdateSlide,
  'deck.move_to': deckMoveTo, 'deck.preview': deckPreview,
};

// The engine's descriptions do not know this app's slide limit, Library permission or screen-only rules.
export const describedRules: Record<string, readonly (readonly [string, string])[]> = {
  'deck.create': [['array of slideContent objects', 'array of 1–60 slideContent objects'],
    ['invalid slide/style fields;', 'invalid slide/style fields, unauthorized Library asset references, or missing active chat for agent asset checks;']],
  'deck.add_slide': [['optional 1-based index)', 'optional 1-based index, 1–60)'],
    ['position is out of range;', 'position is out of range, deck already has 60 slides, or Library assets are unauthorized;']],
  'deck.update_slide': [[' chartType,', ''], ['with the layout;', 'with the layout, or Library assets are unauthorized;']],
  'deck.duplicate_slide': [['slideId is unavailable;', 'slideId is unavailable or the deck already has 60 slides;']],
  'deck.move_to': [['current slide count)', 'current slide count, 1–60)']],
  'deck.set_style': [['style fields are invalid,;', 'style fields are invalid, or Library image references in header/footer are unauthorized;']],
  'deck.export': [['the host has no structured renderer;', 'structured export lacks an open chat;']],
  'deck.preview': [['use deck.capture instead.', 'use deck.capture instead (this command is uiOnly).'],
    ["Fails when: CommandRefusal('INPUT')", "Fails when: CommandRefusal('HUMAN_REQUIRED') when called by an agent; CommandRefusal('INPUT')"]],
};

function description({ id, description: engine }: SlideTool<z.ZodType>) {
  return (describedRules[id] ?? []).reduce((text, [from, to]) => text.replace(from, to), engine);
}

export function deckCommand(tool: SlideTool<z.ZodType>, guard?: Guard) {
  const input = inputs[tool.id] ?? tool.input;
  return command({
    id: tool.id, description: description(tool), input, output: tool.output, risk: tool.risk,
    ...(tool.inputSchema && { inputSchema: tool.inputSchema as Record<string, unknown> }),
    ...(tool.outputSchema && { outputSchema: tool.outputSchema as Record<string, unknown> }),
    ...(tool.uiOnly && { uiOnly: true }),
    ...(tool.guidanceCapabilities && { guidanceCapabilities: tool.guidanceCapabilities }),
    ...(tool.example !== undefined && { example: tool.example }),
    apply: async (data, caller) => {
      try {
        guard?.(data, caller);
        return await tool.apply(data, caller as unknown as EngineCaller);
      } catch (error) { throw plainFailure(error); }
    },
  });
}

export function engineRegistry(registry: DesktopRegistry, adapt: (tool: SlideTool<z.ZodType>) => void = (tool) => {
  registry.register(deckCommand(tool));
}): SlideToolRegistry {
  return { register: (tool) => adapt(tool as unknown as SlideTool<z.ZodType>) };
}

function patchReferences({ html, image, source }: z.infer<typeof deckUpdateSlide>['patch']) {
  const references: [string, SlideReferenceKind][] = [...libraryRefs(html ?? '')].map((reference) => [reference, 'image']);
  if (image) references.push([image.reference, 'image']);
  if (source) references.push([source.reference, 'chart']);
  return references;
}

/** A layout change rebuilds the slide, so every reference it names is checked again, even one the slide already had. */
export function recheckRelaidSlide(store: DeckStore, assets: CheckedSlideAssets): Guard {
  return (data, caller) => {
    const { id, slideId, patch } = data as z.infer<typeof deckUpdateSlide>;
    if (caller.actor === 'user' || !patch.layout) return;
    const previous = store.get({ id }).slides.find((slide) => slide.id === slideId)?.content.layout;
    if (!previous || previous === patch.layout) return;
    for (const [reference, kind] of patchReferences(patch)) {
      assets.authorize(reference, kind, caller as unknown as EngineCaller);
    }
  };
}
