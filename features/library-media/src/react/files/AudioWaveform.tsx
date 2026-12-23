import { useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { useT } from '@jini-ai/ui';

export function AudioWaveform({ audio, src, size, useTHook = useT }: {
  audio: RefObject<HTMLAudioElement | null>; src: string; size?: number; useTHook?: typeof useT;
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
      const { default: WaveSurfer } = await import('wavesurfer.js');
      if (controller.signal.aborted) return;
      const style = getComputedStyle(element);
      const wave = WaveSurfer.create({ container: element, media, url: src, height: 48, barWidth: 2, barGap: 2,
        waveColor: style.getPropertyValue('--muted').trim(), progressColor: style.color, cursorColor: style.color,
        fetchParams: { signal: controller.signal }, normalize: true });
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
  }, [audio, src, size]);
  return <div className="difm-audio-waveform">
    <div ref={container} aria-label={t('Audio waveform')} />
    {state === 'loading' && <p role="status">{t('Loading preview…')}</p>}
    {state === 'error' && <p role="status">{t('Waveform is unavailable. Use the audio controls to seek.')}</p>}
  </div>;
}
