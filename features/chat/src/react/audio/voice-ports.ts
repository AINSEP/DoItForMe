import type { AudioProvider } from '@difm/contracts/audio';
import type { AudioVoice } from '@difm/contracts/audio';
import type { PushToTalkCapture } from '@jini-ai/voice';

export type ReadBrowserAudio = (provider?: AudioProvider) => {
  prepare?: () => Promise<void>;
  voices?: () => AudioVoice[];
  onVoicesChanged?: (refresh: () => void) => () => void;
  createCapture?: () => PushToTalkCapture;
  speak?: (options: { text: string; voice: string; speed: number; signal: AbortSignal }) => Promise<void>;
} | undefined;
