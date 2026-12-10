import { CommandRefusal } from '@difm/commands';
import { loadSampleBoard } from '../../adapters/design/samples.ts';
import { defineCommand, type Caller, type CommandRegistry, type Risk } from '@difm/commands';
import { z } from 'zod';
import { designBoardAddSamples, designBoardHash, designInputs, styleGuide, type DesignBoard, type StyleGuide } from '@difm/contracts';
import type { CaptureWaits } from '../../adapters/design/capture.ts';
import { captureScreen } from '../../adapters/design/capture.ts';
import { exportBoard } from '../../adapters/design/export.ts';
import { designCraft } from '../../core/design/guidance.ts';
import { assetIds, sanitizeScreenHtml } from '../../core/design/html.ts';
import type { ImageProcessor } from '../../core/ports.ts';
import { placeImage, type DesignImage } from '../../adapters/design/place-image.ts';
import { placeScreen, resolveSketch } from '../../core/design/layout.ts';
import type { DesignStore } from '../../adapters/design/store.ts';
import { compileScreenCss } from '../../adapters/design/tailwind.ts';

export type DesignPorts<C extends Caller> = {
  registry: CommandRegistry<C>; store: DesignStore; waits: CaptureWaits; images: ImageProcessor; image: DesignImage<C>;
  saveExport: (file: { name: string; bytes: Uint8Array }) => Promise<{ id: string }>;
  navigate: (caller: C, page: string) => void;
  compileCss: typeof compileScreenCss;
};

type Spec<I extends z.ZodType, C extends Caller> = {
  id: string; description: string; input: I; risk: Risk; uiOnly?: boolean; example?: z.input<I>; guidanceCapabilities?: readonly string[];
  apply: (input: z.output<I>, caller: C) => unknown;
};

function register<I extends z.ZodType, C extends Caller>(registry: CommandRegistry<C>, spec: Spec<I, C>) {
  registry.register(defineCommand<C>()({ ...spec, output: z.unknown(), outputSchema: { type: 'object' } }));
}

export function outline(board: DesignBoard) {
  const { id, title, revision, style, screens, marks, assets } = board;
  return {
    id, title, revision, style,
    screens: screens.map(({ id: screenId, title: name, frame, x, y, width, height, revision: version, marks: notes }) =>
      ({ id: screenId, title: name, frame, x, y, width, height, revision: version, annotations: notes.length })),
    sketchMarks: marks.length, assets: assets.map(({ id: assetId, label, width, height }) => ({ id: assetId, src: `asset:${assetId}`, label, width, height })),
  };
}

function mergeStyle(current: StyleGuide, patch: z.output<typeof designInputs.styleSet>['style']): StyleGuide {
  return styleGuide.parse({ ...current, ...patch, colors: { ...current.colors, ...patch.colors }, fonts: { ...current.fonts, ...patch.fonts } });
}

/**
 * Shows a board after the agent creates or opens it. A chat turn opens it only in the window whose assistant started
 * the request; an agent with no app window (an outside MCP client) falls back to the app-wide navigation.
 */
function showBoard<C extends Caller>(caller: C, navigate: DesignPorts<C>['navigate'], id: string) {
  if (caller.actor === 'agent') navigate(caller, `design/${id}`);
}

function registerBoardReads<C extends Caller>({ registry, store, navigate }: DesignPorts<C>) {
  register(registry, { id: 'design.board.list', description: 'List Studio › Design boards, optionally filtered by title.', input: designInputs.boardList, risk: 'read',
    apply: ({ query, title: wanted }) => store.list().filter(({ title }) => title.toLowerCase().includes((query ?? wanted ?? '').trim().toLowerCase())) });
  register(registry, { id: 'design.board.open', description: 'Open a design board: returns its style guide, screens, positions and the design guidance. Pass screenId to also read that screen\'s HTML. Opens the board in the app unless navigate is false.',
    input: designInputs.boardOpen, risk: 'read', apply: ({ id, screenId, navigate: show }, caller) => {
      const board = store.get(id);
      if (show !== false) showBoard(caller, navigate, id);
      const screen = screenId ? board.screens.find((item) => item.id === screenId) : undefined;
      if (screenId && !screen) throw new CommandRefusal('INPUT', 'This screen is not on the board.');
      return { ...outline(board), guidance: designCraft, ...(screen ? { screen: { id: screen.id, title: screen.title, frame: screen.frame, html: screen.html, annotations: screen.marks } } : {}) };
    } });
  register(registry, { id: 'design.board.get', description: 'Read a full design board for the canvas.', input: designInputs.boardGet, risk: 'read', uiOnly: true,
    apply: ({ id }) => store.get(id) });
}

function sampleCopyTitle(title: string, store: DesignStore) {
  const titles = new Set(store.list().map((board) => board.title.toLowerCase()));
  let candidate = title;
  for (let copy = 2; titles.has(candidate.toLowerCase()); copy++) candidate = `${title} ${copy}`;
  return candidate;
}

function registerBoardWrites<C extends Caller>({ registry, store, navigate, compileCss }: DesignPorts<C>) {
  register(registry, { id: designBoardAddSamples,
    description: 'Create a new Samples board with twelve editable mobile screens across three design directions. Names additional copies Samples 2, Samples 3, and so on. Returns the board ID and route without opening or replacing any board.',
    input: designInputs.boardAddSamples, risk: 'local-reversible', apply: async (_input, { actor, signal }) => {
      const seed = await loadSampleBoard(signal);
      signal?.throwIfAborted();
      const board = store.create({ ...seed, title: sampleCopyTitle(seed.title, store) });
      // Large, embedded sample HTML would offload the whole tool result. The agent only needs the board link.
      const { id, title } = board;
      const route = designBoardHash(id);
      return actor === 'user' ? { ...board, route } : { id, title, route };
    } });
  register(registry, { id: 'design.board.create', description: 'Create a Studio › Design board with an optional style guide and open it in the app.', input: designInputs.boardCreate, risk: 'local-reversible',
    apply: ({ title, style }, caller) => {
      const board = store.create({ title });
      if (style) store.setBoard(board.id, { style: mergeStyle(store.get(board.id).style, style) });
      showBoard(caller, navigate, board.id);
      return { ...board, style: store.get(board.id).style, guidance: caller.actor === 'agent' ? designCraft : undefined };
    } });
  register(registry, { id: 'design.board.rename', description: 'Rename a design board.', input: designInputs.boardRename, risk: 'local-reversible',
    apply: ({ id, title }) => { store.setBoard(id, { title }); return { id, title }; } });
  register(registry, { id: 'design.board.delete', description: 'Move a design board to Trash.', input: designInputs.boardDelete, risk: 'local-reversible',
    apply: ({ id }, caller) => { store.remove(id, { actor: caller.actor, turn: caller.turn, operationId: caller.operationId }); return { id, trashed: true }; } });
  register(registry, { id: 'design.style.set', description: 'Change the board style guide (colors, fonts, radius, spacing unit, tone). Every screen is restyled to match.', input: designInputs.styleSet, risk: 'local-reversible',
    apply: async ({ boardId, style: patch }) => {
      const board = store.get(boardId);
      const style = mergeStyle(board.style, patch);
      store.setBoard(boardId, { style });
      for (const screen of board.screens) store.screens.update(boardId, screen.id, { css: await compileCss(screen.html, style) });
      return { boardId, style };
    } });
}

function missingAssets(html: string, board: DesignBoard) {
  const known = new Set(board.assets.map(({ id }) => id));
  const missing = [...assetIds(html)].filter((id) => !known.has(id));
  return missing.length ? [`Unknown asset tokens: ${missing.join(', ')}. Use tokens returned by design.image.place.`] : [];
}

function screenReply(screen: DesignBoard['screens'][number], warnings: string[]) {
  const { id, title, frame, x, y, width, height, revision } = screen;
  return { screenId: id, title, frame, x, y, width, height, revision, warnings, next: 'Check it visually with design.screen.capture.' };
}

function registerScreenWrites<C extends Caller>({ registry, store, compileCss }: DesignPorts<C>) {
  register(registry, { id: 'design.screen.add', description: 'Add one screen (static HTML fragment with Tailwind classes) in a phone, tablet or desktop frame. Call once per screen so screens appear progressively. Position is optional; screens are laid out in a row.',
    input: designInputs.screenAdd, risk: 'local-reversible', guidanceCapabilities: ['ui-design'], apply: async ({ boardId, title, frame = 'phone', html: raw, position, after }) => {
      const board = store.get(boardId);
      const { html, warnings } = sanitizeScreenHtml(raw);
      const css = await compileCss(html, board.style);
      const previous = after ? board.screens.find(({ id }) => id === after) : undefined;
      const place = placeScreen(board, frame, { after: previous, position });
      return screenReply(store.screens.add({ boardId, title, frame, html, css, ...place }), [...warnings, ...missingAssets(html, board)]);
    } });
  register(registry, { id: 'design.screen.update', description: 'Change any combination of a screen’s title, frame, position, or HTML. Get boardId and screenId from design.board.open. For a shared palette change use design.style.set and verify screens with design.screen.capture.',
    input: designInputs.screenUpdate, risk: 'local-reversible',
    example: { boardId: '00000000-0000-4000-8000-000000000000', screenId: '00000000-0000-4000-8000-000000000001', title: 'Overview' },
    apply: async ({ boardId, screenId, html: raw, title, frame, position }) => {
      const board = store.get(boardId);
      const cleaned = raw === undefined ? undefined : sanitizeScreenHtml(raw);
      const css = cleaned ? await compileCss(cleaned.html, board.style) : undefined;
      const screen = store.screens.update(boardId, screenId, { title, frame, ...position, ...(cleaned ? { html: cleaned.html, css } : {}) });
      return screenReply(screen, cleaned ? [...cleaned.warnings, ...missingAssets(cleaned.html, board)] : []);
    } });
  register(registry, { id: 'design.screen.duplicate', description: 'Duplicate a screen next to the original, for variants.', input: designInputs.screenDuplicate, risk: 'local-reversible',
    apply: ({ boardId, screenId, title }) => {
      const source = store.screen(boardId, screenId);
      const place = placeScreen(store.get(boardId), source.frame, { after: source });
      const { html, css, frame, width } = source;
      return screenReply(store.screens.add({ boardId, title: title ?? `${source.title} copy`, frame, html, css, width, ...place }), []);
    } });
  register(registry, { id: 'design.screen.remove', description: 'Remove a screen from the board.', input: designInputs.screenRemove, risk: 'local-reversible',
    apply: ({ boardId, screenId }) => { store.screens.remove(boardId, screenId); return { boardId, screenId, removed: true }; } });
}

function registerCanvasCommands<C extends Caller>(ports: DesignPorts<C>) {
  const { registry, store, waits, images } = ports;
  register(registry, { id: 'design.screen.capture', description: 'Capture a screen as an image you can see. With markup true, returns the owner\'s latest marked-up image and notes for that screen.',
    input: designInputs.screenCapture, risk: 'read', apply: (input, caller) => captureScreen({ store, waits, images, ...input, signal: caller.signal }) });
  register(registry, { id: 'design.sketch.add', description: 'Draw on the board: arrows between screens (from/to {screenId} or {x,y}), sticky notes (near a screen or at a position), boxes and text.',
    input: designInputs.sketchAdd, risk: 'local-reversible', apply: ({ boardId, items }) => {
      const specs = resolveSketch(items, store.listScreens(boardId));
      store.addMarks(boardId, specs);
      return { boardId, added: specs.map(({ id, type }) => ({ id, type })) };
    } });
  register(registry, { id: 'design.image.place', description: 'Add an image to the board from a Library reference (for example an image-gen result), an https URL, a screen screenshot or an uploaded data URL. Returns src (asset:ID) for an img inside a screen. Set onBoard false to only register it for screens.',
    input: designInputs.imagePlace, risk: 'local-reversible', apply: async (input, caller) => {
      const { token, ...asset } = await placeImage({ ...ports, input, caller });
      // The agent transport redacts properties named token. This is a board-local image src, not a credential.
      return caller.actor === 'agent' ? { ...asset, src: token } : { ...asset, token };
    } });
  register(registry, { id: 'design.annotate', description: 'Draw marks over a screen (box, circle, arrow, note, highlight) in the screen\'s CSS pixels, for example to point at a change. replace true clears earlier marks.',
    input: designInputs.annotate, risk: 'local-reversible', apply: ({ boardId, screenId, marks, replace }) => {
      const screen = store.screen(boardId, screenId);
      const added = marks.map((mark) => ({ ...mark, id: crypto.randomUUID() }));
      store.screens.update(boardId, screenId, { marks: [...(replace ? [] : screen.marks), ...added].slice(-60) });
      return { screenId, marks: added.length };
    } });
  register(registry, { id: 'design.export', description: 'Export a board as a zip of standalone HTML pages or React components (one per screen) with the compiled Tailwind stylesheet. Saves the zip in Library.',
    input: designInputs.export, risk: 'local-reversible', apply: async ({ boardId, format }, caller) => {
      const { name, bytes, files } = await exportBoard(store.get(boardId), format, ports.compileCss);
      const item = await ports.saveExport({ name, bytes });
      return { name, libraryId: item.id, files, ...(caller.actor === 'user' ? { zipBase64: Buffer.from(bytes).toString('base64') } : {}) };
    } });
}

function registerCanvasSaves<C extends Caller>({ registry, store, waits }: DesignPorts<C>) {
  register(registry, { id: 'design.layout.save', description: 'Save screen positions and hand-drawn board elements.', input: designInputs.layoutSave, risk: 'local-reversible', uiOnly: true,
    apply: ({ boardId, positions, sketch }) => { store.media.saveLayout(boardId, positions, sketch); return { saved: true }; } });
  register(registry, { id: 'design.thumbnail.save', description: 'Store a rendered screen capture.', input: designInputs.thumbnailSave, risk: 'local-reversible', uiOnly: true,
    apply: ({ boardId, screenId, ...shot }) => {
      const saved = store.media.saveThumbnail(boardId, screenId, shot);
      if (saved) waits.notify(screenId);
      return { saved };
    } });
  register(registry, { id: 'design.markup.save', description: 'Store the owner\'s marked-up screen image and notes for the assistant.', input: designInputs.markupSave, risk: 'local-reversible', uiOnly: true,
    apply: ({ boardId, screenId, dataUrl, note }) => ({ id: store.media.saveMarkup(boardId, screenId, dataUrl, note) }) });
}

export function registerDesignCommands<C extends Caller>(ports: DesignPorts<C>) {
  registerBoardReads(ports);
  registerBoardWrites(ports);
  registerScreenWrites(ports);
  registerCanvasCommands(ports);
  registerCanvasSaves(ports);
}
