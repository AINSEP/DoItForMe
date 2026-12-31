import type { useT } from '@jini-ai/ui';

import { useMemo, useRef, useState, type MutableRefObject } from 'react';
import type { AudioBridge, AudioSettings } from '@difm/contracts/audio';
import { PushToTalkMicButton, usePushToTalk, type PushToTalkController } from '@jini-ai/voice/react';
import { gettingReady, useVoiceReadiness, type VoiceReadiness } from './voice-readiness.js';
import { selectMicrophoneSource, stopPlaybackOnCapture, type MicrophonePorts } from './microphone-source.js';
import { pushToTalkShortcut, useVoiceShortcut } from './voice-shortcut.js';
import { useSpokenReply, type ReplyListener } from './use-spoken-reply.js';
import '@jini-ai/voice/react/styles.css';
import './audio.css';

// The host supplies its icon control, including the platform pointer and keyboard handling.
type ChatAudioIcon = import('react').ComponentType<import('react').ComponentPropsWithRef<'button'> & { label: string; icon: string }>;

type TextUi = { useT: typeof useT; IconButton: ChatAudioIcon };

function isHoldKey(key: string) { return key === ' ' || key === 'Enter'; }

type PreviewFactory = NonNullable<Parameters<typeof usePushToTalk>[1]>['createPreview'];

function Microphone({ mic, source, insert, preview, ui }: {
  mic: PushToTalkController; source: Parameters<typeof usePushToTalk>[0]['source']; insert: (text: string) => void; ui: TextUi;
  preview: MutableRefObject<PreviewFactory>;
}) {
  return <span aria-keyshortcuts={pushToTalkShortcut}
    onPointerDownCapture={(event) => {
      if (!event.isPrimary || event.button !== 0) event.stopPropagation();
    }}
    onKeyDown={(event) => {
      if (!isHoldKey(event.key)) return;
      event.preventDefault();
      if (!event.repeat) mic.startHold();
    }}
    onKeyUp={(event) => {
      if (!isHoldKey(event.key)) return;
      event.preventDefault();
      mic.endHold();
    }}
    onBlur={() => mic.endHold()}>
    {/* keepHoldOutside: a status line appearing under the composer moves the button out from under a held pointer. */}
    <PushToTalkMicButton source={source} onTranscript={insert} keepHoldOutside useTHook={ui.useT} usePushToTalkHook={(_, options) => {
      // The button builds the preview that shows words in the composer during a hold. Our controller lives
      // outside the button (shortcut and status need it), so hand the preview on; without it no words appear.
      preview.current = options?.createPreview;
      return mic;
    }} />
  </span>;
}

function ReplyControls({ speech, recording, ui }: { speech: ReturnType<typeof useSpokenReply>; recording: boolean; ui: TextUi }) {
  const t = ui.useT();
  return <>
    {speech.phase !== 'playing' && <ui.IconButton label={t('Play reply')} icon="volume-up-line" onClick={speech.play} disabled={recording} />}
    {speech.phase !== 'idle' && <ui.IconButton label={t('Stop playback')} icon="stop-circle-line" onClick={speech.stop} />}
  </>;
}

function ReadinessStatus({ state, retry, ui }: { state?: VoiceReadiness; retry: () => void; ui: TextUi }) {
  const t = ui.useT();
  if (!state?.asked) return null;
  if (state.phase === 'preparing') return <p role="status">{t(gettingReady)}</p>;
  if (state.phase === 'ready') return <p role="status">{t('Voice is ready. Hold to talk.')}</p>;
  if (state.phase !== 'failed') return null;
  return <p role="alert">{t(state.reason ?? '')} <button type="button" className="difm-button" onClick={retry}>{t('Try again')}</button></p>;
}

function VoiceStatus({ mic, speech, voice, ui }: {
  mic: PushToTalkController; speech: ReturnType<typeof useSpokenReply>; voice: ReturnType<typeof useVoiceReadiness>; ui: TextUi;
}) {
  const t = ui.useT();
  const { isRecording, ariaLive, label } = mic.indicator;
  // A failed download is told once, with its retry, by the readiness line.
  const captureError = ariaLive === 'assertive' && !isRecording && voice.state?.phase !== 'failed';
  return <div className="difm-voice-status">
    <ReadinessStatus ui={ui} state={voice.state} retry={() => void voice.readiness?.request()} />
    {captureError && <p role="alert">{t(label)} <a href="/settings?tab=voice">{t('Voice settings')}</a></p>}
    {speech.phase === 'blocked' && <p role="status">{t('Select Play reply to allow audio.')}</p>}
    {speech.error && <p role="alert">{speech.error}</p>}
  </div>;
}

/** Shows the capture's own reason, where it has one, on both the mic button and the status line. */
function withReason(mic: PushToTalkController, reason: string | undefined, preparing: boolean): PushToTalkController {
  if (preparing && mic.indicator.label === 'Requesting microphone…') return { ...mic, indicator: { ...mic.indicator, label: gettingReady } };
  const failed = mic.indicator.ariaLive === 'assertive' && !mic.indicator.isRecording;
  return failed && reason ? { ...mic, indicator: { ...mic.indicator, label: reason } } : mic;
}

function useMicrophone({ bridge, microphone, active, insert, ports, conversationId }: {
  bridge?: AudioBridge; microphone?: AudioSettings['providers'][number]; active: boolean; insert: (text: string) => void;
  ports: MicrophonePorts; conversationId?: string;
}) {
  const stopPlayback = useRef<(() => void) | null>(null);
  // Provider settings may refresh without a selection change. Depend on the capture-relevant values.
  const { id, kind, enabled, credentialId, credentialLabel } = microphone ?? {};
  const { browserProvider, createServerSource } = ports;
  const [reason, setReason] = useState<string>();
  const voice = useVoiceReadiness(browserProvider(id && kind ? { id, kind, enabled: Boolean(enabled), name: id,
    transcribe: true, synthesize: false } : undefined)?.prepare);
  const unready = Boolean(voice.readiness) && voice.state?.phase !== 'ready';
  const source = useMemo(() => {
    if (!active || !bridge) return null;
    const provider = id && kind ? { id, kind, enabled: Boolean(enabled), credentialId, credentialLabel,
      name: id, transcribe: true, synthesize: false } : undefined;
    return stopPlaybackOnCapture(selectMicrophoneSource({ provider, bridge, ports: { browserProvider, createServerSource }, report: setReason }),
      () => stopPlayback.current?.());
  }, [active, bridge, id, kind, enabled, credentialId, credentialLabel, browserProvider, createServerSource, conversationId]);
  const preview = useRef<PreviewFactory>(undefined);
  // Jini gives up on a start after 15 seconds; a first download can take longer.
  const mic = usePushToTalk({ source, onTranscript: insert, startTimeoutMs: unready ? Infinity : undefined }, {
    describeUnavailable: ({ reason }) => reason?.endsWith('.') ? reason : undefined,
    createPreview: () => preview.current?.(),
  });
  useVoiceShortcut(mic, Boolean(source));
  return { mic: withReason(mic, reason, voice.state?.phase === 'preparing'), source, stopPlayback, preview, voice };
}

export function useChatAudio({ bridge, settings, active, conversationId, listen, insert, ui, voicePorts }: {
  bridge?: AudioBridge; ui: TextUi; voicePorts: MicrophonePorts &
    Pick<Parameters<typeof useSpokenReply>[0], 'speakViaServer'>; settings?: AudioSettings; active: boolean; conversationId?: string;
  listen: ReplyListener; insert: (text: string) => void;
}) {
  const { preferences, providers } = settings ?? { preferences: undefined, providers: [] };
  const microphone = providers.find(({ id, transcribe }) => id === preferences?.microphone && transcribe);
  const replies = providers.find(({ id, synthesize }) => id === preferences?.replies && synthesize);
  const { mic, source, stopPlayback, preview, voice } = useMicrophone({ bridge, microphone, active, insert, ports: voicePorts, conversationId });
  const recording = mic.indicator.isRecording || mic.indicator.label === 'Transcribing…' || mic.indicator.label === 'Requesting microphone…'
    || mic.indicator.label === gettingReady;
  const speech = useSpokenReply({ ...voicePorts, bridge, provider: replies, preferences, active, recording, conversationId, listen });
  stopPlayback.current = speech.stop;
  return {
    controls: bridge && <span className="difm-voice-controls">
      <Microphone ui={ui} mic={mic} source={source} insert={insert} preview={preview} />
      {replies?.enabled && speech.reply && <ReplyControls ui={ui} speech={speech} recording={recording} />}
    </span>,
    status: bridge && <VoiceStatus ui={ui} mic={mic} speech={speech} voice={voice} />,
  };
}
