import { CommandRefusal } from '@difm/commands';
import { deckImport } from '@difm/contracts';
import type { DeckStore } from '@jini-ai/office/slides';
import type { CommandCaller as EngineCaller, SlideTool } from '@jini-ai/office/slides/tools';
import { z } from 'zod';
import type { Presentations } from '../../core/presentation-ports.js';
import { command, type CommandCaller, type DesktopRegistry } from '../command.js';
import { workspaceFileGrants } from '../pdf/access.js';
import { plainFailure } from './registry.js';

const omittedNotice = (count: number) => count
  ? `${count} charts, drawings or pictures could not be imported. The original file is still in the Library.` : undefined;

type Created = { notice?: string };

async function importPresentation(create: SlideTool<z.ZodType>, presentations: Presentations, source: string, caller: CommandCaller) {
  const chatId = caller.chatScope?.libraryChatId;
  if (caller.actor !== 'user' && !chatId) throw new CommandRefusal('INPUT', 'Deck commands require an active chat.');
  const file = await presentations.open({ reference: source,
    ...(caller.actor !== 'user' && { chatId: chatId!, approved: workspaceFileGrants(caller.chatScope) ?? [] }) });
  const { title, slides, omitted } = await presentations.read({ file, ...(caller.signal && { signal: caller.signal }),
    saveImages: (images) => presentations.saveImages(images, {
      ...(chatId && { chatId }), ...(caller.signal && { signal: caller.signal }),
    }) });
  const created = await create.apply({ title, slides }, caller as unknown as EngineCaller) as Created;
  if (caller.actor === 'user') return { ...created, ...(omitted && { omitted }) };
  const notice = [created.notice, omittedNotice(omitted)].filter(Boolean).join(' ');
  return { ...created, ...(notice && { notice }) };
}

/** The engine has no PowerPoint import, so this reads the file and hands the slides to its create tool. */
export function registerDeckImport(registry: DesktopRegistry, create: SlideTool<z.ZodType>, presentations: Presentations) {
  const [full, outline] = (create.output as z.ZodUnion<[z.ZodObject, z.ZodObject]>).options;
  registry.register(command({ id: 'deck.import', description: 'Open a PowerPoint (.pptx) file from the Library as a new editable slide deck.\nUse when: The user asks to open, edit or convert an uploaded or dropped PowerPoint presentation.\nDon\'t use when: Creating a deck from scratch — use deck.create instead; opening an existing deck — use deck.open instead.\nArguments: source (required LIB file reference of a .pptx file).\nReturns: The new deck outline (full SlideDeck for user callers), with a notice when some content could not be imported.\nSide effects: Creates a deck and saves the pictures inside the file to the Library. The original file is unchanged.\nFails when: Throws CommandRefusal with code INPUT if the file is unavailable, is not a PowerPoint file, or has no slides or more than 60; or UNAVAILABLE if disabled.\nKeywords: import powerpoint, open pptx, convert presentation to deck. Examples: "Open this PowerPoint so we can edit it"; "Turn the attached pptx into slides".',
    input: deckImport, output: z.union([full.extend({ omitted: z.number().int().optional() }), outline]),
    risk: 'local-reversible', apply: async ({ source }, caller) => {
      try { return await importPresentation(create, presentations, source, caller); }
      catch (error) { throw plainFailure(error); }
    } }));
}
