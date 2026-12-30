import type { ComponentProps } from 'react';
import type { AudioBridge } from '@difm/contracts/audio';
import { bindAudioTranscription, bindVoicePreferences } from '../bridge.ts';
import { useT } from '@jini-ai/ui';
import { useChatAudio as useAudio, VoiceSettings as Settings, useSpokenReply } from '@difm/chat/react';
import { browserProvider } from './audio-provider.ts';
import { IconButton } from '../shared/IconButton.tsx';
import { createChatRecordingSource } from '../audio/chat-recording-source.ts';
import { speakViaServer } from '../audio/play-audio.ts';

function createServerSource({ bridge, provider }: { bridge: AudioBridge; provider: string }) {
  return createChatRecordingSource(bindAudioTranscription(bridge, provider));
}

const ui = { useT, IconButton, browserProvider };
export function useBoundSpokenReply(props: Omit<Parameters<typeof useSpokenReply>[0], 'browserProvider' | 'speakViaServer'>) {
  return useSpokenReply({ ...props, browserProvider, speakViaServer });
}
export function useChatAudio(props: Omit<Parameters<typeof useAudio>[0], 'ui' | 'voicePorts'>) {
  return useAudio({ ...props, ui, voicePorts: { browserProvider, createServerSource, speakViaServer } });
}
export function VoiceSettings({ bridge, ...props }: Omit<ComponentProps<typeof Settings>, 'ui' | 'saveSettings'> & { bridge?: AudioBridge }) {
  return <Settings {...props} ui={ui} saveSettings={bridge && bindVoicePreferences(bridge)} />;
}
