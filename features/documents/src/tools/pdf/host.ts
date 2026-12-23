/** Jini's PDF commands on this app's command registry, with this app's access rules, limits and error types. */
import { AsyncLocalStorage } from 'node:async_hooks';
import { CommandRefusal, revisionBinding, StaleInverseError } from '@difm/commands';
import { ToolInputError } from '@jini-ai/core';
import type { PdfFindMatch } from '@jini-ai/office/pdf';
import { CommandRefusal as PdfRefusal, type PdfLibrary, type PdfSigningService } from '@jini-ai/office/pdf/signing';
import {
  registerPdfAgentCommands as registerJiniAgentCommands, registerPdfCommands as registerJiniCommands,
  type PdfCommandDefinition, type PdfCommandPorts as JiniPorts, type PdfToolRegistry,
} from '@jini-ai/office/pdf/tools';
import { maxCountedPdfBytes } from '../../core/host-pdf.js';
import type { VisibleDocument } from '../../core/library-ports.js';
import { command, type CommandCaller, type DesktopRegistry } from '../command.js';
import { allowChatPdf, requireChatRun } from './access.js';

const unshared = 'Use a PDF the user shared with the assistant on the PDFs page or made available in this conversation.';
// Jini reports these as refusals; here they are faults, so they keep failing as they did.
const faults: Record<string, string> = {
  'The stored PDF bytes are unavailable.': 'The stored PDF is unavailable.',
  'The PDF import did not create a Library item.': 'The PDF import did not create a Library item.',
};

function hostError(error: unknown) {
  if (!(error instanceof PdfRefusal)) return error;
  if (error.reason === 'The PDF is unavailable in this session.') return new ToolInputError({ message: unshared });
  if (faults[error.reason]) return new Error(faults[error.reason], { cause: error });
  const bare = error.code === 'HUMAN_REQUIRED' && error.reason === 'A signer response is required.';
  return new CommandRefusal(error.code, bare ? undefined : error.reason, { cause: error });
}

async function translated<T>(work: () => T | Promise<T>) {
  try { return await work(); }
  catch (error) { throw hostError(error); }
}

async function undoing(inverse: () => void | Promise<void>) {
  try { await inverse(); }
  catch (error) {
    if (error instanceof PdfRefusal && error.code === 'CHANGED') throw new StaleInverseError(error.reason, { cause: error });
    throw hostError(error);
  }
}

const maxFindText = 32_000;

/** Keeps the text given to the assistant within this app's output limit, and says when it was cut. */
function cutMatches(matches: PdfFindMatch[]) {
  let room = maxFindText;
  const end = matches.findIndex(({ text, near }) => (room -= text.length + (near?.length ?? 0)) < 0);
  if (end < 0) return matches;
  const cut: PdfFindMatch = { page: matches[end]!.page, text: '', bounds: { x: 0, y: 0, width: 0, height: 0 }, source: 'lines-skipped',
    reason: `Results were cut at 32,000 characters and ${matches.length - end} more matches were left out. Search fewer pages or give a query.` };
  return [...matches.slice(0, end), cut];
}

const counting = new AsyncLocalStorage<true>();
const counts = new Set(['pdf.list', 'pdf.open', 'pdf.import']);
const chatRunOnly = new Set(['pdf.inspect', 'pdf.fill', 'pdf.merge', 'pdf.split', 'pdf.extract']);

/** Jini's page counter has no size limit, so the files it asks for while listing are withheld above ours. */
function countedLibrary(library: PdfLibrary): PdfLibrary {
  return { ...library,
    read: async (input) => counting.getStore() && (library.entry(input)?.size ?? 0) > maxCountedPdfBytes ? undefined : library.read(input) };
}

async function apply(definition: PdfCommandDefinition, input: unknown, caller: CommandCaller) {
  const { id } = definition;
  if (chatRunOnly.has(id)) requireChatRun(caller, { localUser: id === 'pdf.fill' });
  const run = () => definition.apply(input as never, caller as never);
  const output = await translated(async () => counts.has(id) ? counting.run(true, run) : run());
  return id === 'pdf.find_text' && caller.actor !== 'user' ? cutMatches(output as PdfFindMatch[]) : output;
}

/** The two screen-only writes keep the risk and hand-off this app gave them. */
function screenOnly(definition: PdfCommandDefinition, library: Pick<PdfLibrary, 'entry'>) {
  if (definition.id === 'pdf.export') {
    return { risk: 'external' as const, approvalBinding: revisionBinding('1', 'pdf.export', definition.input,
      (input) => JSON.stringify(library.entry(input as { id: string }) ?? null)) };
  }
  if (definition.id === 'pdf.signingEdit') {
    return { risk: 'bulk' as const, humanStep: { reason: 'human-signature' as const,
      hint: 'Open the PDF signing workspace to apply or clear the signing mark.', assistedBy: 'pdf.start_signing' } };
  }
}

function hostBinding({ approvalBinding }: PdfCommandDefinition) {
  if (!approvalBinding) return;
  const { freshness, definitionVersion } = approvalBinding;
  return { definitionVersion, freshness: { kind: freshness.kind,
    readRevision: (caller: CommandCaller, json: string) => translated(() => freshness.readRevision(caller as never, json)) } };
}

function hostCommand(definition: PdfCommandDefinition, library: Pick<PdfLibrary, 'entry'>) {
  const { approval, inverse } = definition;
  return command({
    ...definition,
    // Jini reads every scanned page it is asked for.
    description: definition.description.replace('; up to 8 new OCR pages per call', ''),
    approvalBinding: hostBinding(definition),
    ...screenOnly(definition, library),
    ...(approval && { approval: (input: unknown, caller: CommandCaller) => translated(() => approval(input as never, caller as never)) }),
    ...(inverse && { inverse: (input: unknown, caller: CommandCaller) => {
      const record = inverse(input as never, caller as never);
      return (output: unknown, raw: unknown) => {
        const undo = record(output, raw);
        return undo && (() => undoing(undo));
      };
    } }),
    apply: (input: unknown, caller: CommandCaller) => apply(definition, input, caller),
  } as unknown as Parameters<typeof command>[0]);
}

function hostRegistry(registry: DesktopRegistry, library: Pick<PdfLibrary, 'entry'>): PdfToolRegistry {
  return { register: (definition) => registry.register(hostCommand(definition as unknown as PdfCommandDefinition, library)) };
}

export type PdfCommandPorts = Omit<JiniPorts, 'registry' | 'library' | 'canAccess' | 'signing'> & {
  registry: DesktopRegistry; library: PdfLibrary; signing: PdfSigningService;
  /** The whole Library, for chat-linked drafts and attachments. */
  visible?: VisibleDocument;
};

export function registerPdfCommands({ registry, library, visible, ...ports }: PdfCommandPorts) {
  const canAccess = (id: string, caller: CommandCaller) => caller.actor === 'user'
    || allowChatPdf({ scope: caller.chatScope, id, isShared: library.isShared, visible });
  registerJiniCommands({ ...ports, library: countedLibrary(library), registry: hostRegistry(registry, library),
    canAccess: canAccess as JiniPorts['canAccess'] });
}

export function registerPdfAgentCommands({ registry, library, allowed, api }: {
  registry: DesktopRegistry; api: JiniPorts['api']; library: PdfLibrary; allowed: (id: string, caller: CommandCaller) => boolean;
}) {
  registerJiniAgentCommands({ api, library, registry: hostRegistry(registry, library), allowed: allowed as never });
}
