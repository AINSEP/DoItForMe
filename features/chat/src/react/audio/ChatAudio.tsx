import type { useT } from '@jini-ai/ui';

type TextUi = { useT: typeof useT; IconButton: ChatAudioIcon };
import { useRef } from 'react';
import type { AudioBridge, AudioSettings } from '@difm/contracts/audio';
import { pushToTalkShortcut, usePushToTalk } from './use-push-to-talk.js';
import { useSpokenReply, type ReplyListener } from './use-spoken-reply.js';
import './audio.css';

// The host supplies its icon control, including the platform pointer and keyboard handling.
type ChatAudioIcon = import('react').ComponentType<import('react').ComponentPropsWithRef<'button'> & { label: string; icon: string }>;

function isHoldKey(key: string) { return key === ' ' || key === 'Enter'; }

function Microphone({ mic, ui }: { mic: ReturnType<typeof usePushToTalk>; ui: TextUi }) {
  const t = ui.useT();
  return <ui.IconButton label={t('Hold to talk ({pushToTalkShortcut})', { pushToTalkShortcut })} icon="mic-line" aria-keyshortcuts={pushToTalkShortcut}
    aria-pressed={mic.phase === 'recording'} aria-disabled={mic.phase === 'working'}
    onPointerDown={(event) => {
      if (!event.isPrimary || event.button !== 0 || mic.phase === 'working') return;
      event.currentTarget.setPointerCapture(event.pointerId);
      mic.start('pointer');
    }}
    onPointerUp={() => mic.stop('pointer')} onLostPointerCapture={() => mic.stop('pointer')}
    onPointerCancel={() => mic.cancel()}
    onKeyDown={(event) => {
      if (!isHoldKey(event.key)) return;
      event.preventDefault();
      if (!event.repeat) mic.start('button-key');
    }}
    onKeyUp={(event) => {
      if (!isHoldKey(event.key)) return;
      event.preventDefault();
      mic.stop('button-key');
    }}
    onBlur={() => mic.stop('button-key')} />;
}

function ReplyControls({ speech, recording, ui }: { speech: ReturnType<typeof useSpokenReply>; recording: boolean; ui: TextUi }) {
  const t = ui.useT();
  return <>
    {speech.phase !== 'playing' && <ui.IconButton label={t('Play reply')} icon="volume-up-line" onClick={speech.play} disabled={recording} />}
    {speech.phase !== 'idle' && <ui.IconButton label={t('Stop playback')} icon="stop-circle-line" onClick={speech.stop} />}
  </>;
}

function VoiceStatus({ mic, speech, ui }: { mic: ReturnType<typeof usePushToTalk>; speech: ReturnType<typeof useSpokenReply>; ui: TextUi }) {
  const t = ui.useT();
  const notice = mic.phase === 'recording' ? 'Listening… release to transcribe or press Esc to cancel' : mic.phase === 'working' ? 'Transcribing…' : null;
  return <div className="difm-voice-status">
    {notice && <p role="status">{t(notice)}</p>}
    {mic.error && <p role="alert">{mic.error} <a href="#/settings?tab=voice">{t('Voice settings')}</a></p>}
    {speech.phase === 'blocked' && <p role="status">{t('Select Play reply to allow audio.')}</p>}
    {speech.error && <p role="alert">{speech.error}</p>}
  </div>;
}

export function useChatAudio({ bridge, settings, active, conversationId, listen, insert, ui, voicePorts }: {
  bridge?: AudioBridge; ui: TextUi; voicePorts: Pick<Parameters<typeof usePushToTalk>[0], 'browserProvider' | 'captureAudio'> &
    Pick<Parameters<typeof useSpokenReply>[0], 'speakViaServer'>; settings?: AudioSettings; active: boolean; conversationId?: string;
  listen: ReplyListener; insert: (text: string) => void;
}) {
  const { preferences, providers } = settings ?? { preferences: undefined, providers: [] };
  const microphone = providers.find(({ id, transcribe }) => id === preferences?.microphone && transcribe);
  const replies = providers.find(({ id, synthesize }) => id === preferences?.replies && synthesize);
  const stopPlayback = useRef<(() => void) | null>(null);
  const mic = usePushToTalk({ ...voicePorts, bridge, provider: microphone, active: active && Boolean(bridge), insert,
    beforeCapture: () => stopPlayback.current?.() });
  const recording = mic.phase !== 'idle';
  const speech = useSpokenReply({ ...voicePorts, bridge, provider: replies, preferences, active, recording, conversationId, listen });
  stopPlayback.current = speech.stop;
  return {
    controls: bridge && <span className="difm-voice-controls">
      <Microphone ui={ui} mic={mic} />
      {replies?.enabled && speech.reply && <ReplyControls ui={ui} speech={speech} recording={recording} />}
    </span>,
    status: bridge && <VoiceStatus ui={ui} mic={mic} speech={speech} />,
  };
}
