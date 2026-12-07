import { useT } from '@jini-ai/ui';
import { useCallback } from 'react';
import type { NoteLink } from '@difm/notes';
import type { NotesBridge } from '../../../contracts/notes.ts';
import { linkHref, useNotesRead } from '../../shared/notes.ts';

export function Backlinks({ bridge, link: { kind, id } }: { bridge: NotesBridge; link: NoteLink }) {
  const t = useT();
  const read = useCallback(() => bridge.backlinks({ kind, id }), [bridge, id, kind]);
  const result = useNotesRead({ bridge, read });
  if (result?.error) return <p role="alert">{t(result.error)}</p>;
  if (!result?.value?.length) return null;
  return <section className="difm-note-backlinks">
    <h3>{t('Backlinks')}</h3>
    <ul>{result.value.map((note) => <li key={note.id}><a href={linkHref({ kind: 'note', id: note.id })}>{note.title}</a></li>)}</ul>
  </section>;
}
