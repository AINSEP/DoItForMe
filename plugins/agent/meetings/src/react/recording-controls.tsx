import { useCallback, useEffect, useId, useState, type ReactNode } from 'react';
import type { ComposerDiscoveryGroup, ComposerDiscoveryItem } from '@jini-ai/chat/react';
import type { RecordingFile, RecordingStatus, TranscriptionProvider } from '@difm/contracts/recording';
import type { MeetingActions, MeetingUi } from './ports.ts';
import { RecordingDialog } from './RecordingDialog.tsx';

function elapsed(start: number) {
  const seconds = Math.max(0, Math.floor((Date.now() - start) / 1000));
  return [Math.floor(seconds / 60), seconds % 60].map((value) => String(value).padStart(2, '0')).join(':');
}

function RecordingClock({ startedAt }: { startedAt: number }) {
  const [time, setTime] = useState(() => elapsed(startedAt));
  useEffect(() => {
    const timer = window.setInterval(() => setTime(elapsed(startedAt)), 1000);
    return () => window.clearInterval(timer);
  }, [startedAt]);
  return <span className="difm-recording-clock" aria-hidden="true">{time}</span>;
}

function MicStatus({ status, useT }: { status: RecordingStatus; useT: MeetingUi['useT'] }) {
  const t = useT();
  if (status.phase === 'idle' || status.phase === 'failed') return null;
  const labels = { starting: 'Waiting for microphone', recording: 'Recording', saving: 'Saving recording', saved: 'Recording saved' } as const;
  return <span className="difm-recording-status" data-phase={status.phase}>
    <span role="status" className={status.phase === 'recording' ? 'difm-visually-hidden' : undefined}>{t(labels[status.phase])}</span>
    {status.phase === 'recording' && <RecordingClock startedAt={status.startedAt} />}
  </span>;
}

function TranscriptionChoice({ file, providers, onClose, onSubmit, ui }: {
  file: RecordingFile; providers?: TranscriptionProvider[]; onClose: () => void; onSubmit: (provider: string) => void; ui: MeetingUi;
}) {
  const { useT, DialogForm } = ui;
  const t = useT();
  const field = useId();
  const help = useId();
  const [choice, setChoice] = useState<string>();
  const connected = providers?.filter((provider) => provider.connected) ?? [];
  const provider = connected.find(({ id }) => id === choice) ?? connected[0];
  return <RecordingDialog ui={ui} title={t('Transcribe recording')} close={onClose}>
    <DialogForm onSubmit={(event) => { event.preventDefault(); if (provider) onSubmit(provider.id); }}
      actions={<button className="difm-button is-primary" type="submit" disabled={!provider}>{t('Continue')}</button>}>
      <p className="difm-recording-filename">{file.name}</p>
      {connected.length > 0
        ? <div className="difm-recording-provider">
          <label htmlFor={field}>{t('Speech-to-text provider')}</label>
          <select id={field} aria-describedby={help} value={provider?.id} onChange={(event) => setChoice(event.target.value)}>
            {connected.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select>
          <small id={help}>{t('Review the upload destination before sending this recording.')}</small>
        </div>
        : <p role="status">{t(providers ? 'Enable and connect a speech-to-text provider in Agent Plugins.' : 'Loading transcription providers…')}</p>}
    </DialogForm>
  </RecordingDialog>;
}


function useTranscriptionProviders(bridge: MeetingActions, notesError: MeetingUi['notesError']) {
  const [providers, setProviders] = useState<TranscriptionProvider[]>();
  const [error, setError] = useState<string>();
  useEffect(() => {
    let active = true;
    void bridge.run({ action: 'providers' }).then((value) => {
      if (active) setProviders(value);
    }).catch((error: unknown) => {
      if (active) setError(notesError({ error }));
    });
    return () => { active = false; };
  }, [bridge, notesError]);
  return { providers, error };
}

function RecordingTranscription({ bridge, file, close, submit, ui, useProviders }: {
  bridge: MeetingActions; file: RecordingFile; close: () => void; submit: (provider: string) => void;
  ui: MeetingUi; useProviders: typeof useTranscriptionProviders;
}) {
  const t = ui.useT();
  const { providers, error } = useProviders(bridge, ui.notesError);
  return error
    ? <RecordingDialog ui={ui} title={t('Transcribe recording')} close={close}><p className="difm-recording-filename" role="alert">{t(error)}</p></RecordingDialog>
    : <TranscriptionChoice ui={ui} file={file} providers={providers} onClose={close} onSubmit={submit} />;
}

// Mirrors CommandApprovalError: a proposal the owner did not accept is not a fault.
const unaccepted = new Set([
  'Command approval was declined by the owner, so nothing ran. Do not ask again unless the owner wants it.',
  'Command approval expired: nobody answered in time, so nothing ran. You can ask again if the change is still wanted.',
  'Command approval was not given, so nothing ran.',
]);

function feedbackMessage(text: string) {
  return { text, error: !unaccepted.has(text) };
}

function useRecordingFeedback(notesError: MeetingUi['notesError']) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean }>();
  const run = async (work: () => Promise<void>) => {
    setMessage(undefined);
    setBusy(true);
    try { await work(); }
    catch (error) {
      setMessage(feedbackMessage(notesError({ error })));
    } finally { setBusy(false); }
  };
  return { busy, message, setMessage, run };
}

function DiscardRecordingDialog({ busy, close, discard, ui }: { busy: boolean; close: () => void; discard: () => void; ui: MeetingUi }) {
  const { useT, DialogForm } = ui;
  const t = useT();
  return <RecordingDialog ui={ui} title={t('Discard microphone recording?')} pending={busy} closeLabel={t('Decline')} close={close}>
    <DialogForm onSubmit={(event) => { event.preventDefault(); discard(); }}
      actions={<button className="difm-button is-primary" type="submit" disabled={busy}>{t('Discard recording')}</button>}>
      {null}
    </DialogForm>
  </RecordingDialog>;
}

function RecordingMessage({ message, status, useT }: {
  message: ReturnType<typeof useRecordingFeedback>['message']; status: RecordingStatus; useT: MeetingUi['useT'];
}) {
  const t = useT();
  if (message) return <span className="difm-recording-message" role={message.error ? 'alert' : 'status'}>{t(message.text)}</span>;
  if (status.phase === 'failed') return <span className="difm-recording-message" role="alert">{t(status.error)}</span>;
  return null;
}

export type MeetingComposer = {
  group: ComposerDiscoveryGroup;
  select: (id: string) => boolean;
  indicator: ReactNode;
  message: ReactNode;
};

type RecordingRequest = Parameters<MeetingActions['run']>[0];

function meetingComposer({ t, status, busy, message, request, discard, transcribe, transcript, review, useT }: {
  t: ReturnType<MeetingUi['useT']>; useT: MeetingUi['useT']; status: RecordingStatus; transcript?: RecordingFile; busy: boolean;
  message: ReturnType<typeof useRecordingFeedback>['message']; request: (input: RecordingRequest) => void;
  discard: (id: string) => void; transcribe: (id: string) => void; review: (file: RecordingFile) => void;
}): MeetingComposer {
  const actions = new Map<string, () => void>();
  const items: ComposerDiscoveryItem[] = [];
  const add = (id: string, label: string, action: () => void, description?: string) => {
    id = `meeting-${id}`;
    actions.set(id, action);
    items.push({ id, label: t(label), description, insertText: '' });
  };
  const open = (item: RecordingFile) => request({ action: 'open', reference: item.reference });
  const addStart = () => add('start', 'Record meeting', () => request({ action: 'start' }));
  const addDiscard = (id: string) => add('discard', 'Discard recording', () => discard(id));
  switch (status.phase) {
    case 'idle': case 'failed': addStart(); break;
    case 'starting': addDiscard(status.id); break;
    case 'recording':
      add('stop', 'Stop recording', () => request({ action: 'stop', id: status.id }), `● ${t('Recording')}`);
      addDiscard(status.id);
      break;
    case 'saved':
      addStart();
      addDiscard(status.id);
      add('library', 'Open recording in Library', () => open(status.file));
      if (transcript) {
        add('transcript', 'Open transcript in Library', () => open(transcript));
        add('review', 'Share transcript with this chat and draft a review request', () => review(transcript));
      } else add('transcribe', 'Transcribe recording', () => transcribe(status.id));
      break;
    default: break;
  }
  return {
    group: { id: 'meeting', label: t('Meeting recording'), items },
    select: (id) => {
      if (!id.startsWith('meeting-')) return false;
      if (!busy) actions.get(id)?.();
      return true;
    },
    indicator: status.phase === 'recording' && <MicStatus useT={useT} status={status} />,
    message: <>{status.phase !== 'recording' && <MicStatus useT={useT} status={status} />}<RecordingMessage useT={useT} message={message} status={status} /></>,
  };
}

export function useMeetingControls(bridge: MeetingActions | undefined, chatPage: boolean, showDock: (open: boolean) => void, ui: MeetingUi) {
  const { useT, useRecording, notesError } = ui;
  const t = useT();
  // Capture stays attached to the window when the dock is hidden or the conversation changes.
  const status = useRecording(bridge?.capture);
  const { busy, message, setMessage, run } = useRecordingFeedback(notesError);
  const [discardId, setDiscardId] = useState<string>();
  const [transcribeId, setTranscribeId] = useState<string>();
  const [transcript, setTranscript] = useState<{ recordingId: string; file: RecordingFile }>();
  const [file, setFile] = useState<RecordingFile>();
  const done = useCallback(() => setFile(undefined), []);
  if (!bridge) return {};

  const composer = meetingComposer({ t, useT, status, busy, message,
    transcript: status.phase === 'saved' && transcript?.recordingId === status.id ? transcript.file : undefined,
    request: (input) => void run(async () => { await bridge.run(input); }), discard: setDiscardId, transcribe: setTranscribeId,
    review: (file) => { setFile(file); if (!chatPage) showDock(true); },
  });
  return {
    composer, review: file ? { file, run: bridge.run, done } : undefined,
    dialogs: <>
      {discardId && <DiscardRecordingDialog ui={ui} busy={busy} close={() => setDiscardId(undefined)} discard={() => void run(async () => {
        await bridge.run({ action: 'discard', id: discardId });
        setDiscardId(undefined);
      })} />}
      {status.phase === 'saved' && status.id === transcribeId && <RecordingTranscription ui={ui} useProviders={useTranscriptionProviders} bridge={bridge} file={status.file}
        close={() => setTranscribeId(undefined)} submit={(provider) => {
          setTranscribeId(undefined);
          void run(async () => {
            const result = await bridge.run({ action: 'transcribe', id: status.id, provider });
            if (result.status === 'saved') {
              setTranscript({ recordingId: status.id, file: result });
              setMessage({ text: 'Transcript saved in Library.' });
            } else setMessage({ text: 'No speech was detected in this recording.' });
          });
        }} />}
    </>,
  };
}
