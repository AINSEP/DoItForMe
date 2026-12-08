import { useEffect, useRef, useState } from 'react';
import { isAudioCancelled, type AudioBridge, type AudioSettings } from '../../contracts/audio.ts';
import type { PluginBridge } from '../../contracts/plugins.ts';

export function useAudioSettings({ audio, plugins }: { audio?: AudioBridge; plugins?: PluginBridge }) {
  const [settings, setSettings] = useState<AudioSettings>();
  const [error, setError] = useState(false);
  const revision = useRef(0);
  useEffect(() => {
    if (!audio) return;
    const refresh = () => {
      const current = ++revision.current;
      void audio.read().then((value) => {
        if (current !== revision.current || isAudioCancelled(value)) return;
        setSettings(value);
        setError(false);
      }).catch((error: unknown) => {
        if (current === revision.current && !(error instanceof DOMException && error.name === 'AbortError')) setError(true);
      });
    };
    const unsubscribe = audio.onChanged({ listener: refresh });
    const unsubscribePlugins = plugins?.onChanged?.({ listener: refresh });
    refresh();
    return () => { revision.current++; unsubscribe(); unsubscribePlugins?.(); };
  }, [audio, plugins]);
  const accept = (value: AudioSettings) => { revision.current++; setSettings(value); setError(false); };
  return { settings, error, accept };
}

export type AudioState = ReturnType<typeof useAudioSettings>;
