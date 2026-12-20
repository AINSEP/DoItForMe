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
    description: 'Start an explicit local microphone recording (up to 30 minutes), only when the user asks to record.',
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
    description: 'Read microphone recording status, the active recording ID or the most recent saved Library file.',
    input: empty, output: recordingStatus, risk: 'read', apply: () => recorder.status(),
  }));
  registry.register(command({ id: 'recording.stop',
    description: 'Stop capturing the microphone and save the recording privately in Library. Use recording.status for the ID.',
    input: recordingTarget, output: recordingStatus, risk: 'local-reversible',
    apply: ({ id }) => recorder.stop(id),
  }));
  registry.register(command({ id: 'recording.discard',
    description: 'Discard an unfinished microphone recording or move the saved audio to Trash. Use recording.status for the ID.',
    input: recordingTarget, output: recordingStatus, risk: 'destructive',
    approvalBinding: revisionBinding('1', 'recording.discard', recordingTarget, ({ id }) => recorder.discardRevision(id)),
    approval: () => ({ title: 'Discard microphone recording?', confirmLabel: 'Discard recording', detail: '' }),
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
    description: 'Open the saved microphone recording or transcript in Library by its LIB reference.',
    input: recordingReference, output: recordingFile, risk: 'local-reversible',
    apply: ({ reference }) => {
      const file = get(reference, false);
      open(file);
      return file;
    },
  }));
  registry.register(command({ id: 'recording.prepareReview',
    description: 'Grant only the current chat access to the selected transcript for timestamped decision and to-do proposals.',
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
