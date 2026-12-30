import { CHANGED, CommandRefusal, revisionBinding, defineCommand, type Caller, type CommandRegistry } from '@difm/commands';
import { z } from 'zod';
import {
  recordingFile, recordingReference, type recordingRendererRequest, type recordingRequest,
  recordingStatus, recordingTarget, type RecordingFile,
} from '@difm/contracts/recording';
import { Recorder, type CapturePort } from '../main/recorder.ts';

type RecordingCaller = Caller & { chatScope?: { libraryChatId?: string; documentRefs?: readonly string[] } };
type Ports<C extends RecordingCaller, Client extends object> = ConstructorParameters<typeof Recorder<Client>>[0] & {
  registry: CommandRegistry<C>;
  userCall: (conversationId?: string) => C;
  onRenderer: (handler: (sender: Client, input: z.infer<typeof recordingRendererRequest>) => unknown) => void;
  onRequest: (handler: (sender: Client, input: z.infer<typeof recordingRequest>) => unknown) => void;
  trash: (file: RecordingFile, caller: C) => void;
  get: (reference: string, transcriptOnly: boolean) => RecordingFile;
  open: (file: RecordingFile) => void;
  grant: (input: { conversationId: string; reference: string }) => void;
};

function captureClients<Client extends object>(recorder: Recorder<Client>, capture: CapturePort<Client>) {
  const clients = new Map<Client, string>();
  const target = ({ actor, scope }: Caller) => {
    const entries = [...clients].filter(([sender]) => capture.isOpen(sender));
    if (actor === 'user') return entries.find(([, id]) => id === scope);
    return entries.length === 1 ? entries[0] : undefined;
  };
  return {
    scope: (sender: Client) => clients.get(sender), target,
    attach: (sender: Client, clientId: string) => {
      const previous = clients.get(sender);
      if (previous === clientId) return;
      if (previous) {
        recorder.disconnect(sender, 'The recording window reloaded.');
      } else {
        capture.onClose(sender, () => {
          clients.delete(sender);
          recorder.disconnect(sender, 'The recording window closed.');
        });
      }
      clients.set(sender, clientId);
    },
  };
}

const empty = z.strictObject({});

function registerCaptureCommands<C extends RecordingCaller, Client extends object>({ registry, trash }: Pick<Ports<C, Client>, 'registry' | 'trash'>, recorder: Recorder<Client>, clients: ReturnType<typeof captureClients<Client>>) {
  const command = defineCommand<C>();
  registry.register(command({ id: 'recording.start',
    description: 'Start a local microphone audio recording in the attached app window.\nUse when: the user explicitly asks to start recording audio or a meeting from their microphone.\nDon\'t use when: checking whether a recording is active — use recording.status instead; stopping an ongoing recording — use recording.stop instead.\nArguments: none; pass an empty object {}.\nReturns: RecordingStatus with phase "starting" and id (UUID); pass id to recording.stop or recording.discard.\nSide effects: requires owner approval when invoked by an agent (destructive risk), requests microphone capture in the app window (up to 30 minutes / 5 MB, 60 s permission timeout), and updates recorder phase; does NOT transcribe or share audio with chat.\nFails when: extra keys are passed (INPUT), approval is declined or cancelled (CommandApprovalError), the attached window changed before apply (CHANGED), or no open recording window exists, the window is closing, or another recording is already running.\nKeywords: record microphone, start meeting recording, capture audio. Example requests: "Start recording this meeting"; "Record a quick voice memo from my mic".',
    input: empty, output: recordingStatus, risk: 'local-reversible',
    riskFor: (_, caller) => caller.actor === 'agent' ? 'destructive' : 'local-reversible',
    approvalBinding: revisionBinding('1', 'recording.start', empty, (_, caller) => {
      const client = clients.target(caller);
      if (!client) throw new Error('The recording window is unavailable.');
      return [{ kind: 'recording-window', id: client[1], version: JSON.stringify(recorder.status()) }];
    }),
    approval: () => ({ title: 'Start microphone recording?', confirmLabel: 'Start recording', detail: '' }),
    apply: (_, caller, reviewed) => {
      const client = clients.target(caller);
      if (reviewed && reviewed[0]?.id !== client?.[1]) throw new CommandRefusal(CHANGED);
      return recorder.start(client?.[0], caller.chatScope?.libraryChatId);
    },
  }));
  registry.register(command({ id: 'recording.status',
    description: 'Read the current microphone recording status, active recording ID, or latest saved Library file.\nUse when: checking whether a recording is idle, starting, recording, saving, saved, or failed, or obtaining the recording id or saved LIB reference.\nDon\'t use when: starting, stopping, or discarding a recording — use recording.start, recording.stop, or recording.discard instead; opening the saved file — use recording.open instead.\nArguments: none; pass an empty object {}.\nReturns: RecordingStatus discriminated by phase (idle; starting with id; recording or saving with id and startedAt; saved with id, startedAt, and file { reference, name, path }; or failed with error).\nSide effects: none (read-only); falls back to idle if a previously saved file no longer exists; does NOT start, stop, or change recordings.\nFails when: unexpected arguments are supplied (INPUT).\nKeywords: recording status, active recording id, last voice recording. Example requests: "Is my microphone still recording?"; "Get the ID of my latest meeting recording".',
    input: empty, output: recordingStatus, risk: 'read', apply: () => recorder.status(),
  }));
  registry.register(command({ id: 'recording.stop',
    description: 'Stop an active microphone recording and save the captured audio privately in Library.\nUse when: the user asks to stop recording and keep the audio file in Library.\nDon\'t use when: throwing away a recording without keeping it — use recording.discard instead; checking whether recording is active — use recording.status instead.\nArguments: id (required recording UUID obtained from recording.status or recording.start).\nReturns: RecordingStatus resolving to phase "saved" with id, startedAt, and file { reference, name, path } (use file.reference with recording.open or library.transcribe), or phase "failed" with error.\nSide effects: sends stop capture to the renderer, transitions phase to saving, and stores the audio clip privately in Library; does NOT transcribe the audio or share it into chat.\nFails when: id is not a valid UUID (INPUT), the recording ID does not match an active or saved recording ("This microphone recording is unavailable."), or microphone permission is still pending ("Allow microphone access before stopping the recording.").\nKeywords: stop recording, finish voice memo, save meeting audio. Example requests: "Stop recording now"; "End the meeting recording and save it".',
    input: recordingTarget, output: recordingStatus, risk: 'local-reversible',
    apply: ({ id }) => recorder.stop(id),
  }));
  registry.register(command({ id: 'recording.discard',
    approvalCopy: { title: 'Discard this recording?', summary: 'Throws away this recording.', actionVerb: 'Discard' },
    description: 'Discard an unfinished microphone recording or move the saved recording audio to Trash.\nUse when: the user asks to cancel an in-progress recording without saving or delete a newly saved microphone recording.\nDon\'t use when: stopping and keeping the recording in Library — use recording.stop instead; deleting other Library items — use library.delete instead.\nArguments: id (required recording UUID from recording.status).\nReturns: RecordingStatus with phase "idle".\nSide effects: requires owner approval (destructive risk); aborts an active recording without saving or moves a saved audio file to Trash and resets status to idle; does NOT permanently purge a trashed file.\nFails when: id is not a UUID (INPUT), approval is declined or cancelled (CommandApprovalError), the target changed before apply (CHANGED), or the recording ID is unknown or currently saving ("This microphone recording is unavailable.").\nKeywords: discard recording, cancel audio capture, delete recording. Example requests: "Cancel this recording and throw it away"; "Delete that microphone recording I just made".',
    input: recordingTarget, output: recordingStatus, risk: 'destructive',
    approvalBinding: revisionBinding('1', 'recording.discard', recordingTarget, ({ id }) => recorder.discardRevision(id)),
    approval: ({ id }) => {
      const file = recorder.savedFile(id);
      return { title: 'Discard microphone recording?', confirmLabel: 'Discard recording',
        detail: file ? `${file.name}\nIt moves to Trash, where you can restore it.` : 'The unfinished recording cannot be restored.' };
    },
    apply: ({ id }, caller) => recorder.discard(id, (file) => trash(file, caller)),
  }));
}

function registerFileCommands<C extends RecordingCaller>({ registry, get, open, grant }: Pick<Ports<C, object>, 'registry' | 'get' | 'open' | 'grant'>) {
  const command = defineCommand<C>();
  const reviewTarget = (reference: string, caller: C) => {
    const conversationId = caller.chatScope?.libraryChatId;
    if (!conversationId || (caller.actor === 'agent' && !caller.chatScope?.documentRefs?.includes(reference))) {
      throw new Error('Select the transcript in the current chat to prepare a review.');
    }
    return { conversationId, file: get(reference, true) };
  };
  registry.register(command({ id: 'recording.open',
    description: 'Open a saved microphone recording or its transcript in Library.\nUse when: the user wants to view or play a saved recording or open its transcript in the Library screen.\nDon\'t use when: sharing a transcript with the current chat for review proposals — use recording.prepareReview instead; checking recording state — use recording.status instead.\nArguments: reference (required LIB file reference matching chatFileReference, obtained from recording.status or Library).\nReturns: RecordingFile with reference, name, and path.\nSide effects: opens the referenced recording or transcript in the Library UI; does NOT grant chat access or modify the file.\nFails when: reference does not match the LIB reference format (INPUT) or the file is missing or inaccessible in Library.\nKeywords: open recording, view transcript, play saved audio. Example requests: "Open my meeting recording in Library"; "Show the transcript for that recording".',
    input: recordingReference, output: recordingFile, risk: 'local-reversible',
    apply: ({ reference }) => {
      const file = get(reference, false);
      open(file);
      return file;
    },
  }));
  registry.register(command({ id: 'recording.prepareReview',
    description: 'Grant the current chat access to a selected recording transcript for decision and to-do proposals.\nUse when: the user wants the assistant to extract decisions or follow-up to-dos from a meeting transcript linked to the current chat.\nDon\'t use when: simply opening a recording or transcript in Library — use recording.open instead; staging extracted items after access is granted — use actionItems.propose instead.\nArguments: reference (required LIB transcript reference selected in the current chat).\nReturns: RecordingFile with reference, name, and path.\nSide effects: requires owner approval when invoked by an agent (destructive risk) and grants only the current conversation access to that transcript; does NOT modify the transcript or create tasks or decisions.\nFails when: reference is malformed (INPUT), approval is declined or cancelled (CommandApprovalError), the transcript changed before apply (CHANGED), or there is no active chat or the transcript is not selected in this chat ("Select the transcript in the current chat to prepare a review.").\nKeywords: share meeting transcript, review transcript, extract meeting decisions. Example requests: "Prepare this meeting transcript so you can pull out action items"; "Share the transcript with this chat for a recap".',
    input: recordingReference, output: recordingFile, risk: 'local-reversible',
    riskFor: (_, caller) => caller.actor === 'agent' ? 'destructive' : 'local-reversible',
    approvalBinding: revisionBinding('1', 'recording.prepareReview', recordingReference, ({ reference }, caller) => JSON.stringify(reviewTarget(reference, caller))),
    approval: ({ reference }, caller) => ({ title: 'Share transcript with this chat?', confirmLabel: 'Share transcript',
      detail: reviewTarget(reference, caller).file.name }),
    apply: ({ reference }, caller) => {
      const { conversationId, file } = reviewTarget(reference, caller);
      grant({ conversationId, reference });
      return file;
    },
  }));
}

export function mountMeeting<C extends RecordingCaller, Client extends object>(ports: Ports<C, Client>) {
  const { onRenderer, onRequest, registry, userCall, capture } = ports;
  const recorder = new Recorder(ports);
  const clients = captureClients(recorder, capture);
  registerCaptureCommands(ports, recorder, clients);
  registerFileCommands(ports);
  onRenderer((sender, input) => {
    if (input.action === 'attach') return clients.attach(sender, input.clientId);
    return recorder.accept(sender, input);
  });
  onRequest((sender, request) => {
    const { action } = request;
    const caller = userCall();
    if (action === 'open') return registry.invoke('recording.open', { reference: request.reference }, caller);
    if (action === 'review') return registry.invoke('recording.prepareReview', { reference: request.reference }, userCall(request.conversationId));
    if (action === 'providers') return registry.invoke('library.transcriptionProviders', {}, caller);
    if (action === 'transcribe') {
      const file = recorder.savedFile(request.id);
      if (!file) throw new Error('This microphone recording is unavailable.');
      return registry.invoke('library.transcribe', { reference: file.reference, provider: request.provider }, caller);
    }
    const scope = clients.scope(sender) ?? caller.scope;
    const input = 'id' in request ? { id: request.id } : {};
    return registry.invoke(`recording.${action}`, input, { ...caller, scope });
  });
  return recorder;
}
