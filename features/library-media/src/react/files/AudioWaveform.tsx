import { useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { useT } from '@jini-ai/ui';
import { decodePeaks } from './audio-peaks.js';

const importWaveSurfer = () => import('wavesurfer.js');
type WaveSurferModule = Awaited<ReturnType<typeof importWaveSurfer>>;

type Source = {
  read: () => Promise<Uint8Array | undefined>;
  loadWaveSurfer: () => Promise<WaveSurferModule>;
  loadPeaks: typeof decodePeaks;
};

async function drawWaveform({ element, media, read, loadWaveSurfer, loadPeaks, signal }: Source & {
  element: HTMLElement; media: HTMLAudioElement; signal: AbortSignal;
}) {
  const bytes = await read();
  if (!bytes) throw new Error('The recording has no waveform data.');
  const [{ default: WaveSurfer }, peaks] = await Promise.all([loadWaveSurfer(), loadPeaks(bytes)]);
  if (signal.aborted) return;
  const style = getComputedStyle(element);
  // With peaks supplied and no address, the player keeps streaming its own source and nothing is fetched.
  return WaveSurfer.create({ container: element, media, peaks, height: 48, barWidth: 2, barGap: 2,
    waveColor: style.getPropertyValue('--muted').trim(), progressColor: style.color, cursorColor: style.color, normalize: true });
}

export function AudioWaveform({ audio, size, read, useTHook = useT, loadWaveSurfer = importWaveSurfer, loadPeaks = decodePeaks }: {
  audio: RefObject<HTMLAudioElement | null>; size?: number; read: Source['read']; useTHook?: typeof useT;
  loadWaveSurfer?: Source['loadWaveSurfer']; loadPeaks?: Source['loadPeaks'];
}) {
  const t = useTHook();
  const container = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  useEffect(() => {
    const media = audio.current;
    const element = container.current;
    if (!media || !element) return;
    const controller = new AbortController();
    let dispose: (() => void) | undefined;
    const setup = async () => {
      const wave = await drawWaveform({ element, media, read, loadWaveSurfer, loadPeaks, signal: controller.signal });
      if (!wave) return;
      wave.on('ready', () => setState('ready'));
      wave.on('error', (error) => { if (!controller.signal.aborted && error.name !== 'AbortError') setState('error'); });
      dispose = () => wave.destroy();
    };
    // Audio playback can stream large files without the waveform decoder reading them into memory.
    if (size !== undefined && size > 32 * 1024 * 1024) setState('error');
    else void setup().catch((error: unknown) => {
      if (!controller.signal.aborted && (!(error instanceof Error) || error.name !== 'AbortError')) setState('error');
    });
    return () => { controller.abort(); dispose?.(); };
  }, [audio, read, size, loadWaveSurfer, loadPeaks]);
  return <div className="difm-audio-waveform">
    <div ref={container} aria-label={t('Audio waveform')} />
    {state === 'loading' && <p role="status">{t('Loading preview…')}</p>}
    {state === 'error' && <p role="status">{t('Waveform is unavailable. Use the audio controls to seek.')}</p>}
  </div>;
}
