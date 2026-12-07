import { useT } from '@jini-ai/ui';
import { useMemo } from 'react';
import type { readStickyWindow } from '../../bridge.ts';
import { useNotesRead } from '../notes/shared.ts';
import { StickyEditor } from './StickyEditor.tsx';
import './stickies.css';

export function StickyWindow({ bridge }: { bridge: NonNullable<ReturnType<typeof readStickyWindow>> }) {
  const t = useT();
  const events = useMemo(() => ({ onChanged: ({ listener }: { listener: () => void }) => bridge.onChanged(listener) }), [bridge]);
  const result = useNotesRead({ bridge: events, read: bridge.read });
  const note = result?.value;
  return <main className="difm-sticky-window" aria-label={t('Pinned sticky')} data-color={note?.color ?? 'yellow'}>
    {note ? <StickyEditor note={note} save={bridge.save} close={bridge.unpin} />
      : <p role={result?.error ? 'alert' : 'status'}>{t(result?.error ?? 'Loading stickies…')}</p>}
  </main>;
}
