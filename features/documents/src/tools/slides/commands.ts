import { chatDeckComponentId, type WorkspaceContext } from '@difm/contracts';
import type { DeckStore, SlideDocuments, SlideMarkups, SlideRenderer } from '@jini-ai/office/slides';
import {
  deckGuidance as engineGuidance, registerDeckCommands as registerEngineCommands, registerSlideReview as registerEngineReview,
  type SlideTool,
} from '@jini-ai/office/slides/tools';
import type { z } from 'zod';
import type { DocumentFailure, FileExporter } from '../../core/library-ports.js';
import type { Presentations } from '../../core/presentation-ports.js';
import type { CommandCaller, DesktopRegistry } from '../command.js';
import { registerDeckImport } from './import.js';
import { limitExports, limitSlides } from './limits.js';
import { deckCommand, engineRegistry, recheckRelaidSlide, type CheckedSlideAssets } from './registry.js';

// The engine's guidance names a chart style this app does not offer, and lacks this app's own rules.
export const deckGuidance = engineGuidance.replace(', and chartType may be bar (vertical), line or pie', '') +
  'For decks longer than five slides or high-stakes decks, show the titles-only outline before building. ' +
  'Before delivering, use deck.capture with each slide ID and current revision to check the actual render for clipping, contrast, readable labels and consistent alignment. Fix issues with deck.update_slide. ' +
  'Use approved Library images only. To edit a PowerPoint file from the Library as a deck, use deck.import. ';

type Ports = { store: DeckStore; assets: CheckedSlideAssets; documents: SlideDocuments; exportFile: FileExporter; renderer: SlideRenderer;
  presentations: Presentations; navigate: (page: string) => void; report?: DocumentFailure;
  setWorkspace: (caller: CommandCaller, workspace: WorkspaceContext) => void };

export function registerDeckCommands({ registry, presentations, report, setWorkspace, ...ports }: Ports & { registry: DesktopRegistry }) {
  const store = limitSlides(ports.store);
  const guards: Record<string, ReturnType<typeof recheckRelaidSlide>> = { 'deck.update_slide': recheckRelaidSlide(store, ports.assets) };
  let create: SlideTool<z.ZodType> | undefined;
  registerEngineCommands({
    ...ports, store, renderer: limitExports(ports.renderer), ids: { component: chatDeckComponentId },
    ...(report && { report: (failure) => { report(failure); } }),
    setWorkspace: (caller, workspace) => setWorkspace(caller as unknown as CommandCaller, workspace as WorkspaceContext),
    registry: engineRegistry(registry, (tool) => {
      // It deletes for good, without this app's Trash.
      if (tool.id === 'deck.delete') return;
      if (tool.id === 'deck.create') create = tool;
      registry.register(deckCommand(tool, guards[tool.id]));
    }),
  });
  registerDeckImport(registry, create!, presentations);
}

export function registerSlideReview({ registry, renderer, ...ports }: {
  registry: DesktopRegistry; store: DeckStore; documents: SlideDocuments; markups: SlideMarkups; renderer: SlideRenderer;
}) {
  registerEngineReview({ ...ports, renderer: limitExports(renderer), registry: engineRegistry(registry) });
}
