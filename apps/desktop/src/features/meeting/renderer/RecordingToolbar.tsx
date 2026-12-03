import { useCallback, useEffect, useId, useState } from 'react';
import { useT } from '@jini-ai/ui';
import { IconButton } from '../../../renderer/components/IconButton.tsx';
import { DialogForm } from '../../../renderer/components/WorkspaceDialog.tsx';
import { notesError } from '../../../renderer/pages/notes/shared.ts';
import type { RecordingBridge, RecordingFile, RecordingStatus, TranscriptionProvider } from '../contracts/index.ts';
import { useRecording } from './capture.ts';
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

function MicStatus({ status }: { status: RecordingStatus }) {
  const t = useT();
  if (status.phase === 'idle' || status.phase === 'failed') return null;
  const labels = { starting: 'Waiting for microphone', recording: 'Recording', saving: 'Saving recording', saved: 'Recording saved' } as const;
  return <span className="difm-recording-status" data-phase={status.phase}>
    <span role="status">{t(labels[status.phase])}</span>
    {status.phase === 'recording' && <RecordingClock startedAt={status.startedAt} />}
  </span>;
}

function TranscriptionChoice({ file, providers, onClose, onSubmit }: {
  file: RecordingFile; providers?: TranscriptionProvider[]; onClose: () => void; onSubmit: (provider: string) => void;
}) {
  const t = useT();
  const field = useId();
  const help = useId();
  const [choice, setChoice] = useState<string>();
  const connected = providers?.filter((provider) => provider.connected) ?? [];
  const provider = connected.find(({ id }) => id === choice) ?? connected[0];
  return <RecordingDialog title={t('Transcribe recording')} close={onClose}>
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


type Run = (work: () => Promise<void>) => Promise<void>;

function useRecordingFeedback() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean }>();
  const run: Run = async (work) => {
    setMessage(undefined);
    setBusy(true);
    try { await work(); }
    catch (error) {
      const text = notesError({ error });
      setMessage({ text, error: text !== 'Command approval was declined or expired.' });
    } finally { setBusy(false); }
  };
  return { busy, message, setMessage, run };
}

function RecordingButtons({ bridge, status, busy, run }: {
  bridge: RecordingBridge; status: RecordingStatus; busy: boolean; run: Run;
}) {
  const t = useT();
  const [discardId, setDiscardId] = useState<string>();
  const recording = status.phase === 'recording';
  const canDiscard = ['starting', 'recording', 'saved'].includes(status.phase);
  return <>
    {recording
      ? <IconButton label={t('Stop recording')} icon="stop-fill" className="difm-icon-button difm-recording-stop" disabled={busy}
        onClick={() => void run(async () => { await bridge.request({ action: 'stop', id: status.id }); })} />
      : <IconButton label={t('Start microphone recording')} icon="mic-line" disabled={busy || status.phase === 'starting' || status.phase === 'saving'}
        onClick={() => void run(async () => { await bridge.request({ action: 'start' }); })} />}
    {canDiscard && 'id' in status &&
      <IconButton label={t('Discard recording')} icon="delete-bin-line" disabled={busy}
        onClick={() => setDiscardId(status.id)} />}
    {discardId && <RecordingDialog title={t('Discard microphone recording?')} pending={busy}
      closeLabel={t('Decline')} close={() => setDiscardId(undefined)}>
      <DialogForm onSubmit={(event) => {
        event.preventDefault();
        void run(async () => {
          await bridge.request({ action: 'discard', id: discardId });
          setDiscardId(undefined);
        });
      }} actions={<button className="difm-button is-primary" type="submit" disabled={busy}>{t('Discard recording')}</button>}>
        {null}
      </DialogForm>
    </RecordingDialog>}
  </>;
}

function TranscriptButtons({ file, latest, onReview, busy, choose, open }: {
  file: RecordingFile; latest?: RecordingFile; onReview: (file: RecordingFile) => void;
  busy: boolean; choose: () => void; open: (file: RecordingFile) => void;
}) {
  const t = useT();
  return <>
    <IconButton label={t('Open recording in Library')} icon="folder-open-line" disabled={busy} onClick={() => open(file)} />
    {latest
      ? <>
        <IconButton label={t('Open transcript in Library')} icon="file-text-line" disabled={busy} onClick={() => open(latest)} />
        <IconButton label={t('Share transcript with this chat and draft a review request')} icon="sparkling-2-line" disabled={busy}
          onClick={() => onReview(latest)} />
      </>
      : <IconButton label={t('Transcribe recording')} icon="file-text-line" disabled={busy} onClick={choose} />}
  </>;
}

function SavedRecording({ bridge, status, onReview, feedback }: {
  bridge: RecordingBridge; status: Extract<RecordingStatus, { phase: 'saved' }>;
  onReview: (file: RecordingFile) => void; feedback: ReturnType<typeof useRecordingFeedback>;
}) {
  const { busy, run, setMessage } = feedback;
  const [choosing, setChoosing] = useState(false);
  const [providers, setProviders] = useState<TranscriptionProvider[]>();
  const [transcript, setTranscript] = useState<RecordingFile>();
  const openChooser = () => {
    setChoosing(true);
    setProviders(undefined);
    setMessage(undefined);
    void bridge.request({ action: 'providers' }).then(setProviders).catch((error: unknown) => {
      setChoosing(false);
      setMessage({ text: notesError({ error }), error: true });
    });
  };
  const open = (file: RecordingFile) => void run(async () => { await bridge.request({ action: 'open', reference: file.reference }); });
  return <>
    <TranscriptButtons file={status.file} latest={transcript} onReview={onReview} busy={busy} choose={openChooser} open={open} />
    {choosing && <TranscriptionChoice file={status.file} providers={providers} onClose={() => setChoosing(false)}
      onSubmit={(provider) => {
        setChoosing(false);
        void run(async () => {
          const result = await bridge.request({ action: 'transcribe', id: status.id, provider });
          if (result.status === 'saved') {
            setTranscript(result);
            setMessage({ text: 'Transcript saved in Library.' });
          } else setMessage({ text: 'No speech was detected in this recording.' });
        });
      }} />}
  </>;
}

function RecordingMessage({ message, status }: {
  message: ReturnType<typeof useRecordingFeedback>['message']; status: RecordingStatus;
}) {
  const t = useT();
  if (message) return <span className="difm-recording-message" role={message.error ? 'alert' : 'status'}>{t(message.text)}</span>;
  if (status.phase === 'failed') return <span className="difm-recording-message" role="alert">{t(status.error)}</span>;
  return null;
}

function RecordingToolbar({ bridge, onReview }: { bridge?: RecordingBridge; onReview: (file: RecordingFile) => void }) {
  const t = useT();
  const status = useRecording(bridge);
  const feedback = useRecordingFeedback();
  if (!bridge) return null;
  return <div className="difm-recording-controls" role="group" aria-label={t('Meeting recording')}>
    <MicStatus status={status} />
    <RecordingButtons bridge={bridge} status={status} busy={feedback.busy} run={feedback.run} />
    {status.phase === 'saved' && <SavedRecording key={status.id} bridge={bridge} status={status} onReview={onReview} feedback={feedback} />}
    <RecordingMessage message={feedback.message} status={status} />
  </div>;
}

export function useMeetingControls(bridge: RecordingBridge | undefined, chatPage: boolean, showDock: (open: boolean) => void) {
  const [file, setFile] = useState<RecordingFile>();
  const done = useCallback(() => setFile(undefined), []);
  const onReview = (transcript: RecordingFile) => { setFile(transcript); if (!chatPage) showDock(true); };
  return {
    toolbar: <RecordingToolbar bridge={bridge} onReview={onReview} />,
    review: file && bridge ? { file, bridge, done } : undefined,
  };
}
