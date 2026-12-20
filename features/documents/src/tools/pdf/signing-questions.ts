import { randomUUID } from 'node:crypto';
import { CommandRefusal } from '@difm/commands';
import { approvalLifetimeMs, type PdfSignatureResponse } from '@difm/contracts';
import { pdfSigningLabels } from '@difm/pdf';
import { z } from 'zod';
import { isMark, sameSigner } from '../../adapters/pdf/signing-fields.js';
import { command, jsonOutput, nativeOutput, type CommandCaller } from '../command.js';
import type { PdfSigningCommands, PdfViews } from './command-ports.js';
import { appearance, signingTarget, updateFieldTarget } from './signing-schemas.js';
import { pdfFileInput } from './schemas.js';

type Ports = PdfSigningCommands & { views: PdfViews; show: (caller: CommandCaller, page: string) => void };

function choiceContext(caller: CommandCaller) {
  const choose = caller.chatScope?.chooseInChat;
  if (!choose || !caller.signal) throw new CommandRefusal('HUMAN_REQUIRED');
  return { choose, signal: caller.signal };
}

function openPdf(caller: CommandCaller, id: string) {
  const workspace = caller.chatScope?.workspace;
  return (workspace?.page === 'pdfs' && workspace.recordId === id)
    || (workspace?.viewer?.active?.preview === 'pdf' && workspace.viewer.active.id === id);
}

type Target = { id: string; revision: number };
type SignatureRequest = { requestId: string; save: (answer: PdfSignatureResponse) => { saved: boolean } };
type PendingRequests = Map<string, SignatureRequest>;

function readDraft({ signing, requireAccess }: Pick<Ports, 'signing' | 'requireAccess'>) {
  return ({ id, revision }: Target, caller: CommandCaller) => {
    requireAccess(id, caller);
    const state = signing.state({ id });
    if (state.draft.revision !== revision || state.draft.signedCopy) throw new CommandRefusal('INPUT', 'The signing draft changed. Reload it and try again.');
    return state;
  };
}

function registerFieldQuestion({ registry, library }: Ports, current: ReturnType<typeof readDraft>) {
  registry.register(command({ output: jsonOutput, id: 'pdf.ask_field_value', input: updateFieldTarget, risk: 'read',
    description: 'Ask in an inline choice card for an unknown signing field value, including free text or a checkbox choice. Use only when the chat, PDF, memory and today cannot supply the value. This does not edit the draft.',
    apply: async (input, caller) => {
      const { draft } = current(input, caller);
      const field = draft.fields.find(({ id }) => id === input.fieldId);
      if (!field || field.value || isMark(field.kind)) throw new CommandRefusal('INPUT', 'Choose an empty non-signature field.');
      const { choose, signal } = choiceContext(caller);
      const options = field.kind === 'checkbox' ? [{ label: 'Checked', value: 'yes' }, { label: 'Unchecked', value: 'no' }] : undefined;
      const answer = await choose({ title: 'Signing field value', signal, options,
        prompt: `${library.entry(input)!.name} · ${field.label ?? pdfSigningLabels[field.kind]} · Page ${field.page}${field.signer ? ` · ${field.signer}` : ''}` });
      current(input, caller);
      const value = answer && ('text' in answer ? answer.text : answer.choice === 'yes');
      return value === undefined ? { status: 'cancelled' } : { status: 'answered', fieldId: field.id, value };
    },
  }));
}

function registerSignatureChoice(ports: Ports, current: ReturnType<typeof readDraft>, pending: PendingRequests) {
  const { registry, library } = ports;
  registry.register(command({ output: jsonOutput, id: 'pdf.create_signature', input: signingTarget, risk: 'local-reversible',
    description: 'When the owner asked you to sign but has no saved mark, offer to create their signature once. Wait for the owner to type or draw and save it in the PDF viewer. If saved, immediately reread pdf.signing_state and continue the original request without asking them to repeat it. Do not proceed on cancellation.',
    apply: async (input, caller) => {
      const { id } = input;
      const before = current(input, caller);
      const marks = before.draft.fields.filter((field) => isMark(field.kind) && !field.value);
      // Flat PDF marks exist only in the proposed batch until approval. Adoption can precede placement.
      if (before.saved || pending.has(id)) throw new CommandRefusal('INPUT', 'No new reusable signature is needed for this draft.');
      const { choose, signal } = choiceContext(caller);
      const answer = await choose({ title: 'No saved signature', prompt: library.entry(input)!.name,
        signal, options: [{ label: 'Create your signature once', value: 'create' }, { label: 'Stop signing', value: 'stop' }] });
      if (!answer || !('choice' in answer) || answer.choice !== 'create') return { status: 'cancelled' };
      if (current(input, caller).saved || pending.has(id)) throw new CommandRefusal('INPUT', 'The saved signature changed. Review the draft again.');
      const signers = assignedSigners(marks);
      const saved = await waitForSignature({ ports, input, caller, current, pending, signers, signal });
      return { status: saved ? 'saved' : 'cancelled' };
    },
  }));
}

function assignedSigners(marks: readonly { signer: string }[]) {
  return marks.some(({ signer }) => !signer) ? [] : [...new Set(marks.map(({ signer }) => signer))];
}

function waitForSignature({ ports: { signing, views, show }, input, caller, current, pending, signers, signal }: {
  ports: Ports; input: Target; caller: CommandCaller; current: ReturnType<typeof readDraft>; pending: PendingRequests; signers: string[]; signal: AbortSignal;
}) {
  const { id } = input;
  const lifetime = AbortSignal.any([signal, AbortSignal.timeout(approvalLifetimeMs)]);
  const requestId = randomUUID();
  return new Promise<boolean>((resolve, reject) => {
    const stop = () => finish(false);
    const finish = (saved: boolean) => {
      lifetime.removeEventListener('abort', stop);
      pending.delete(id);
      views.update(id, { signatureRequest: undefined });
      resolve(saved);
    };
    if (lifetime.aborted) { resolve(false); return; }
    lifetime.addEventListener('abort', stop, { once: true });
    pending.set(id, { requestId, save: ({ appearance }) => {
      lifetime.throwIfAborted();
      if (!appearance) { finish(false); return { saved: false }; }
      if (current(input, caller).saved) throw new CommandRefusal('INPUT', 'The saved signature changed. Review the draft again.');
      if (signers.length && !signers.some((signer) => sameSigner(signer, appearance.name))) throw new CommandRefusal('INPUT', 'Enter the name assigned to your signing field.');
      signing.adopt({ appearance });
      finish(true);
      return { saved: true };
    } });
    try {
      views.update(id, { signatureRequest: { requestId, signers } });
      if (!openPdf(caller, id)) show(caller, `pdfs/${id}`);
    } catch (error) {
      // The request could not be shown: clear it and fail the turn instead of reporting a silent "not saved".
      lifetime.removeEventListener('abort', stop);
      pending.delete(id);
      reject(error);
    }
  });
}

export function registerSigningQuestions(ports: Ports) {
  const { registry } = ports;
  const pending: PendingRequests = new Map();
  const current = readDraft(ports);
  registerFieldQuestion(ports, current);
  registerSignatureChoice(ports, current, pending);
  registry.register(command({ ...nativeOutput, id: 'pdf.signingRespond', risk: 'local-reversible',
    humanStep: { reason: 'human-signature', hint: 'Type or draw your own reusable signature in the PDF viewer.', assistedBy: 'pdf.create_signature' },
    description: 'Complete or cancel the owner-only creation of reusable signature artwork.',
    input: pdfFileInput.extend({ requestId: z.uuid(), appearance: appearance.nullable() }),
    apply: (input) => {
      const waiting = pending.get(input.id);
      if (!waiting || waiting.requestId !== input.requestId) throw new CommandRefusal('INPUT', 'This signature request is no longer available.');
      return waiting.save(input);
    },
  }));
}
