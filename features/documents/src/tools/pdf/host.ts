/** Jini's PDF commands on this app's command registry, with this app's access rules, limits and error types. */
import { AsyncLocalStorage } from 'node:async_hooks';
import { CommandRefusal, revisionBinding, StaleInverseError, type ApprovalCopy } from '@difm/commands';
import { approvalLifetimeMs } from '@difm/contracts';
import { ToolInputError } from '@jini-ai/core';
import type { createPdfLibEdits } from '@jini-ai/office/pdf/pdf-lib';
import {
  CommandRefusal as PdfRefusal, StaleInverseError as PdfStaleInverse, type PdfLibrary, type PdfSigningService,
} from '@jini-ai/office/pdf/signing';
import {
  registerPdfAgentCommands as registerJiniAgentCommands, registerPdfCommands as registerJiniCommands,
  type PdfCommandDefinition, type PdfCommandPorts as JiniPorts, type PdfToolRegistry,
} from '@jini-ai/office/pdf/tools';
import type { VisibleDocument } from '../../core/library-ports.js';
import { command, type CommandCaller, type DesktopRegistry } from '../command.js';
import { allowChatPdf, requireChatRun } from './access.js';

const unshared = 'Use a PDF the user shared with the assistant on the PDFs page or made available in this conversation.';
// Jini reports these as refusals; here they are faults, so they keep failing as they did.
const faults: Record<string, string> = {
  'The stored PDF bytes are unavailable.': 'The stored PDF is unavailable.',
  'The PDF import did not create a Library item.': 'The PDF import did not create a Library item.',
};

// Refusals this app words its own way.
const reworded: Record<string, string> = {
  'The PDF is larger than the allowed file size.': 'The PDF viewer supports files up to 64 MB.',
};

function hostError(error: unknown) {
  if (!(error instanceof PdfRefusal)) return error;
  if (error.reason === 'The PDF is unavailable in this session.') return new ToolInputError({ message: unshared });
  if (error.reason.startsWith('A signing draft can contain up to 200 fields.')) {
    return new CommandRefusal('INPUT', 'A document can have up to 200 signing fields.', { cause: error });
  }
  if (error.reason.endsWith('Use one no larger than 900 by 300 pixels.')) {
    return new CommandRefusal('INPUT', 'The signing image exceeds the supported size.', { cause: error });
  }
  if (faults[error.reason]) return new Error(faults[error.reason], { cause: error });
  const bare = error.code === 'HUMAN_REQUIRED' && error.reason === 'A signer response is required.';
  return new CommandRefusal(error.code, bare ? undefined : reworded[error.reason] ?? error.reason, { cause: error });
}

async function translated<T>(work: () => T | Promise<T>) {
  try { return await work(); }
  catch (error) { throw hostError(error); }
}

async function undoing(inverse: () => void | Promise<void>) {
  try { await inverse(); }
  catch (error) {
    if (error instanceof PdfStaleInverse) throw new StaleInverseError(error.reason, { cause: error });
    throw hostError(error);
  }
}

const counting = new AsyncLocalStorage<true>();
const counts = new Set(['pdf.list', 'pdf.open', 'pdf.import']);
const chatRunOnly = new Set(['pdf.inspect', 'pdf.fill', 'pdf.merge', 'pdf.split', 'pdf.extract']);

/** The list needs only a page count: full inspection also loads the text engine and would freeze the app. */
function countingApi(api: PdfHostApi): JiniPorts['api'] {
  return { ...api,
    inspect: async (input) => {
      if (!counting.getStore()) return api.inspect(input);
      // A read can resolve without leaving the thread, so each file gets its own turn.
      await new Promise<void>((resolve) => { setTimeout(resolve, 0); });
      const result = await api.inspectStructure(input);
      return result.kind === 'ok' ? { kind: 'ok', value: { ...result.value, scanned: null, hasTextLayer: null } } : result;
    },
  };
}

async function withSignaturePromptDeadline(caller: CommandCaller, run: (caller: CommandCaller) => unknown) {
  const { chatScope, signal } = caller;
  const choose = chatScope?.chooseInChat;
  if (!chatScope || !choose || !signal) return run(caller);

  const deadline = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await run({ ...caller, signal: AbortSignal.any([signal, deadline.signal]), chatScope: {
      ...chatScope,
      chooseInChat: async (prompt) => {
        const answer = await choose(prompt);
        // Main gives the owner two minutes in the viewer after they choose to open it.
        if (answer && 'choice' in answer && answer.choice === 'create') {
          timer = setTimeout(() => deadline.abort(), approvalLifetimeMs);
        }
        return answer;
      },
    } });
  } finally {
    clearTimeout(timer);
  }
}

async function apply(definition: PdfCommandDefinition, input: unknown, caller: CommandCaller) {
  const { id } = definition;
  if (chatRunOnly.has(id)) requireChatRun(caller, { localUser: id === 'pdf.fill' });
  const run = (commandCaller = caller) => definition.apply(input as never, commandCaller as never);
  return translated(async () => {
    if (id === 'pdf.create_signature') return withSignaturePromptDeadline(caller, run);
    return counts.has(id) ? counting.run(true, run) : run();
  });
}

function hostBinding({ approvalBinding }: PdfCommandDefinition) {
  if (!approvalBinding) return;
  const { freshness, definitionVersion } = approvalBinding;
  return { definitionVersion, freshness: { kind: freshness.kind,
    readRevision: (caller: CommandCaller, json: string) => translated(() => freshness.readRevision(caller as never, json)) } };
}

/** What the approval card says for the commands this app asks about. */
const approvalWords: Record<string, ApprovalCopy> = {
  'pdf.apply_saved_signature': { title: 'Apply your saved signature?', summary: 'Puts your signature and initials on the open fields. No signed copy is saved yet.', actionVerb: 'Apply' },
  'pdf.fill_and_sign': { title: 'Fill and sign this PDF?', summary: 'Fills the fields, signs and saves a separate signed copy. The original stays unchanged.', actionVerb: 'Fill and sign' },
  'pdf.finish_signing': { title: 'Save the signed PDF?', summary: 'Saves a new signed copy. The original stays unchanged.', actionVerb: 'Save signed copy' },
};

/** Export writes a file outside the app, so it keeps this app's higher risk level and is bound to the file as listed. */
function exportRisk(definition: PdfCommandDefinition, library: Pick<PdfLibrary, 'entry'>) {
  if (definition.id !== 'pdf.export') return;
  return { risk: 'external' as const, approvalBinding: revisionBinding('1', 'pdf.export', definition.input,
    (input) => JSON.stringify(library.entry(input as { id: string }) ?? null)) };
}

function hostCommand(definition: PdfCommandDefinition, library: Pick<PdfLibrary, 'entry'>) {
  const { approval, inverse } = definition;
  return command({
    ...definition,
    approvalBinding: hostBinding(definition),
    ...exportRisk(definition, library),
    ...(approvalWords[definition.id] && { approvalCopy: approvalWords[definition.id] }),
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

/** Jini's PDF api plus its structure-only reader, which the page counts use. */
export type PdfHostApi = JiniPorts['api'] & Pick<ReturnType<typeof createPdfLibEdits>, 'inspectStructure'>;

export type PdfCommandPorts = Omit<JiniPorts, 'registry' | 'library' | 'canAccess' | 'signing' | 'api' | 'maxPageCountBytes'> & {
  api: PdfHostApi; registry: DesktopRegistry; library: PdfLibrary; signing: PdfSigningService;
  /** The whole Library, for chat-linked drafts and attachments. */
  visible?: VisibleDocument;
};

export function registerPdfCommands({ registry, library, visible, api, ...ports }: PdfCommandPorts) {
  const canAccess = (id: string, caller: CommandCaller) => caller.actor === 'user'
    || allowChatPdf({ scope: caller.chatScope, id, isShared: library.isShared, visible });
  registerJiniCommands({ ...ports, library, api: countingApi(api), maxFindTextChars: Number.MAX_SAFE_INTEGER, registry: hostRegistry(registry, library),
    canAccess: canAccess as JiniPorts['canAccess'] });
}

export function registerPdfAgentCommands({ registry, library, allowed, api }: {
  registry: DesktopRegistry; api: JiniPorts['api']; library: PdfLibrary; allowed: (id: string, caller: CommandCaller) => boolean;
}) {
  registerJiniAgentCommands({ api, library, registry: hostRegistry(registry, library), allowed: allowed as never });
}
