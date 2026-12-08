import type { AudioProvider } from '@difm/contracts/audio';
import type { AudioVoice } from '@difm/contracts/audio';

export type Capture = { stop: () => void; result: Promise<string | null> };
export type ReadBrowserAudio = (provider?: AudioProvider) => {
  prepare?: () => Promise<void>;
  voices?: () => AudioVoice[];
  onVoicesChanged?: (refresh: () => void) => () => void;
  capture?: (options: { signal: AbortSignal }) => Capture;
  speak?: (options: { text: string; voice: string; speed: number; signal: AbortSignal }) => Promise<void>;
} | undefined;
