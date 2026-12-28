import { chatDeckComponentId, maxDeckExportBytes, type WorkspaceContext } from '@difm/contracts';
import type { DeckStore, SlideDocuments, SlideMarkups, SlideRenderer } from '@jini-ai/office/slides';
import {
  deckGuidance as engineGuidance, registerDeckCommands as registerEngineCommands, registerSlideReview as registerEngineReview,
  type SlideTool,
} from '@jini-ai/office/slides/tools';
import type { z } from 'zod';
import type { DocumentFailure, FileExporter } from '../../core/library-ports.js';
import type { Presentations } from '../../core/presentation-ports.js';
import type { CommandCaller, DesktopRegistry } from '../command.js';
import { presentationPort, registerDeckImport } from './import.js';
import { registerHtmlDisplay } from './format-html.js';
import { deckCommand, engineRegistry, type CheckedSlideAssets } from './registry.js';

// The engine's guidance names a chart style this app does not offer, and lacks this app's own rules.
export const deckGuidance = engineGuidance.replace(', and chartType may be bar (vertical), line or pie', '') +
  'For decks longer than five slides or high-stakes decks, show the titles-only outline before building. ' +
  'Use approved Library images only. To edit a PowerPoint file from the Library as a deck, use deck.import. ';

type Ports = { store: DeckStore; assets: CheckedSlideAssets; documents: SlideDocuments; exportFile: FileExporter; renderer: SlideRenderer;
  presentations: Presentations; navigate: (page: string) => void; report?: DocumentFailure;
  setWorkspace: (caller: CommandCaller, workspace: WorkspaceContext) => void };

export function registerDeckCommands({ registry, presentations, report, setWorkspace, ...ports }: Ports & { registry: DesktopRegistry }) {
  // The import command is composed from these engine tools after they are all registered.
  const tools = new Map<string, SlideTool<z.ZodType>>();
  registerEngineCommands({
    ...ports, ids: { component: chatDeckComponentId },
    // The engine's delete is permanent and skips this app's Trash, so it is left out.
    deckDelete: false, maxExportBytes: maxDeckExportBytes, deckImport: presentationPort(presentations),
    ...(report && { report: (failure) => { report(failure); } }),
    setWorkspace: (caller, workspace) => setWorkspace(caller as unknown as CommandCaller, workspace as WorkspaceContext),
    registry: engineRegistry(registry, (tool) => {
      tools.set(tool.id, tool);
      if (tool.id !== 'deck.import') registry.register(deckCommand(tool));
    }),
  });
  registerHtmlDisplay(registry, ports.store);
  registerDeckImport(registry, { store: ports.store, imported: tools.get('deck.import')!, get: tools.get('deck.get')!,
    create: tools.get('deck.create')! });
}

export function registerSlideReview({ registry, ...ports }: {
  registry: DesktopRegistry; store: DeckStore; documents: SlideDocuments; markups: SlideMarkups; renderer: SlideRenderer;
}) {
  registerEngineReview({ ...ports, registry: engineRegistry(registry) });
}
