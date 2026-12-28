import { CommandRefusal } from '@difm/commands';
import { deckImport } from '@difm/contracts';
import type { DeckImportPort, DeckStore, SlideDeck } from '@jini-ai/office/slides';
import type { CommandCaller as EngineCaller, SlideTool } from '@jini-ai/office/slides/tools';
import { z } from 'zod';
import type { Presentations } from '../../core/presentation-ports.js';
import { command, type CommandCaller, type DesktopRegistry } from '../command.js';
import { workspaceFileGrants } from '../pdf/access.js';
import { plainFailure } from './registry.js';

const omittedNotice = (count: number) => count
  ? `${count} charts, drawings or pictures could not be imported. The original file is still in the Library.` : undefined;

/** The engine's import reads and saves through these, with this app's Library permissions. */
export function presentationPort(presentations: Presentations): DeckImportPort<EngineCaller> {
  // Saved pictures are named after the file, which only `open` is given.
  const names = new WeakMap<object, string>();
  return {
    open: async (source, context) => {
      const caller = context as unknown as CommandCaller;
      const chatId = caller.chatScope?.libraryChatId;
      if (caller.actor !== 'user' && !chatId) throw new CommandRefusal('INPUT', 'Deck commands require an active chat.');
      const file = await presentations.open({ reference: source,
        ...(caller.actor !== 'user' && { chatId: chatId!, approved: workspaceFileGrants(caller.chatScope) ?? [] }) });
      names.set(context, file.name.replace(/\.(?:pptx|potx)$/iu, '').trim().slice(0, 120));
      return file;
    },
    read: presentations.read,
    savePictures: (pictures, context) => {
      const caller = context as unknown as CommandCaller;
      const chatId = caller.chatScope?.libraryChatId;
      const images = pictures.map(({ mime, bytes }, index) =>
        ({ name: `${names.get(context)} - picture ${index + 1}.${mime.split('/')[1]}`, mime, bytes }));
      return presentations.saveImages(images, { ...(chatId && { chatId }), ...(caller.signal && { signal: caller.signal }) });
    },
  };
}

type Imported = { id: string; surfaceId?: string; notice?: string; omitted: { charts: number; drawings: number; pictures: number } };
type Ports = { store: DeckStore; imported: SlideTool<z.ZodType>; get: SlideTool<z.ZodType>; create: SlideTool<z.ZodType> };

/** The engine's import replies with an ID. This app replies with the new deck, as it does after `deck.create`. */
export function registerDeckImport(registry: DesktopRegistry, { store, imported, get, create }: Ports) {
  const [full, outline] = (create.output as z.ZodUnion<[z.ZodObject, z.ZodObject]>).options;
  registry.register(command({ id: 'deck.import', description: 'Open a PowerPoint (.pptx) file from the Library as a new editable slide deck.\nUse when: The user asks to open, edit or convert an uploaded or dropped PowerPoint presentation.\nDon\'t use when: Creating a deck from scratch — use deck.create instead; opening an existing deck — use deck.open instead.\nArguments: source (required LIB file reference of a .pptx file).\nReturns: The new deck outline (full SlideDeck for user callers), with a notice when some content could not be imported.\nSide effects: Creates a deck and saves the pictures inside the file to the Library. The original file is unchanged.\nFails when: Throws CommandRefusal with code INPUT if the file is unavailable, is not a PowerPoint file, or has no slides or more than 60; or UNAVAILABLE if disabled.\nKeywords: import powerpoint, open pptx, convert presentation to deck. Examples: "Open this PowerPoint so we can edit it"; "Turn the attached pptx into slides".',
    input: deckImport, output: z.union([full.extend({ omitted: z.number().int().optional() }), outline]),
    risk: 'local-reversible', apply: async (input, caller) => {
      try {
        const engine = caller as unknown as EngineCaller;
        const { id, surfaceId, notice, omitted: counts } = await imported.apply(input, engine) as Imported;
        const omitted = counts.charts + counts.drawings + counts.pictures;
        if (caller.actor === 'user') return { ...store.get({ id }) as SlideDeck, ...(omitted && { omitted }) };
        const { style, ...deck } = await get.apply({ id }, engine) as Record<string, unknown>;
        const notices = [notice, omittedNotice(omitted)].filter(Boolean).join(' ');
        return { ...deck, ...(surfaceId && { surfaceId }), ...(notices && { notice: notices }) };
      } catch (error) { throw plainFailure(error); }
    } }));
}
