import { useT } from '@jini-ai/ui';
import { useRef } from 'react';
import type { AudioBridge, AudioSettings } from '../../contracts/audio.ts';
import { IconButton } from '../components/IconButton.tsx';
import { pushToTalkShortcut, usePushToTalk } from './use-push-to-talk.ts';
import { useSpokenReply, type ReplyListener } from './use-spoken-reply.ts';
import './audio.css';

function isHoldKey(key: string) { return key === ' ' || key === 'Enter'; }

function Microphone({ mic }: { mic: ReturnType<typeof usePushToTalk> }) {
  const t = useT();
  return <IconButton label={t('Hold to talk ({pushToTalkShortcut})', { pushToTalkShortcut })} icon="mic-line" aria-keyshortcuts={pushToTalkShortcut}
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

function ReplyControls({ speech, recording }: { speech: ReturnType<typeof useSpokenReply>; recording: boolean }) {
  const t = useT();
  return <>
    {speech.phase !== 'playing' && <IconButton label={t('Play reply')} icon="volume-up-line" onClick={speech.play} disabled={recording} />}
    {speech.phase !== 'idle' && <IconButton label={t('Stop playback')} icon="stop-circle-line" onClick={speech.stop} />}
  </>;
}

function VoiceStatus({ mic, speech }: { mic: ReturnType<typeof usePushToTalk>; speech: ReturnType<typeof useSpokenReply> }) {
  const t = useT();
  const notice = mic.phase === 'recording' ? 'Listening… release to transcribe or press Esc to cancel' : mic.phase === 'working' ? 'Transcribing…' : null;
  return <div className="difm-voice-status">
    {notice && <p role="status">{t(notice)}</p>}
    {mic.error && <p role="alert">{mic.error} <a href="#/settings?tab=voice">{t('Voice settings')}</a></p>}
    {speech.phase === 'blocked' && <p role="status">{t('Select Play reply to allow audio.')}</p>}
    {speech.error && <p role="alert">{speech.error}</p>}
  </div>;
}

export function useChatAudio({ bridge, settings, active, conversationId, listen, insert }: {
  bridge?: AudioBridge; settings?: AudioSettings; active: boolean; conversationId?: string;
  listen: ReplyListener; insert: (text: string) => void;
}) {
  const { preferences, providers } = settings ?? { preferences: undefined, providers: [] };
  const microphone = providers.find(({ id, transcribe }) => id === preferences?.microphone && transcribe);
  const replies = providers.find(({ id, synthesize }) => id === preferences?.replies && synthesize);
  const stopPlayback = useRef<(() => void) | null>(null);
  const mic = usePushToTalk({ bridge, provider: microphone, active: active && Boolean(bridge), insert,
    beforeCapture: () => stopPlayback.current?.() });
  const recording = mic.phase !== 'idle';
  const speech = useSpokenReply({ bridge, provider: replies, preferences, active, recording, conversationId, listen });
  stopPlayback.current = speech.stop;
  return {
    controls: bridge && <span className="difm-voice-controls">
      <Microphone mic={mic} />
      {replies?.enabled && speech.reply && <ReplyControls speech={speech} recording={recording} />}
    </span>,
    status: bridge && <VoiceStatus mic={mic} speech={speech} />,
  };
}
