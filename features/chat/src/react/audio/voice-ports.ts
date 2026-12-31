import type { AudioProvider } from '@difm/contracts/audio';
import type { AudioVoice } from '@difm/contracts/audio';
import type { VoiceInputSource } from '@jini-ai/voice';

export type ReadBrowserAudio = (provider?: AudioProvider) => {
  speech?: () => VoiceInputSource & { prepare?: () => Promise<unknown> };
  voices?: () => AudioVoice[];
  onVoicesChanged?: (refresh: () => void) => () => void;
  speak?: (options: { text: string; voice: string; speed: number; signal: AbortSignal }) => Promise<void>;
} | undefined;
