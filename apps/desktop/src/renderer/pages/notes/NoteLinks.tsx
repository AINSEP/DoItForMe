import { useCallback, useState } from 'react';
import type { NoteLink } from '@difm/notes';
import type { NotesBridge } from '../../../contracts/notes.ts';
import { linkHref, useNotesRead } from './shared.ts';

function keyOf({ kind, id }: NoteLink) {
  return `${kind}:${id}`;
}

export function NoteLinks({ links, bridge, exclude, onChange }: {
  links: NoteLink[]; bridge: NotesBridge; exclude?: string; onChange(input: { links: NoteLink[] }): void;
}) {
  const [query, setQuery] = useState('');
  const read = useCallback(() => bridge.links({ query }), [bridge, query]);
  const matches = useNotesRead({ bridge, read });
  const initial = useCallback(() => bridge.links({ query: '' }), [bridge]);
  const labels = useNotesRead({ bridge, read: initial });
  const options = (matches?.value ?? []).filter(({ id }) => id !== exclude);
  const add = ({ key }: { key: string }) => {
    const option = options.find((item) => keyOf(item) === key);
    if (!option) return;
    const { id, kind } = option;
    onChange({ links: [...links, { id, kind }] });
  };
  return <fieldset className="difm-note-links">
    <legend>Linked records</legend>
    <div className="difm-page-actions">
      <input aria-label="Find a record to link" type="search" maxLength={240} value={query} placeholder="Find a note, task, or Library item"
        onChange={(event) => setQuery(event.target.value)} />
      <select value="" aria-label="Add link" disabled={links.length >= 40} onChange={(event) => add({ key: event.target.value })}>
        <option value="">Add link</option>
        {options.filter((entry) => !links.some((link) => keyOf(link) === keyOf(entry)))
          .map((entry) => <option key={keyOf(entry)} value={keyOf(entry)}>{entry.title} ({entry.kind})</option>)}
      </select>
    </div>
    {matches?.error && <p role="alert">{matches.error}</p>}
    {!!links.length && <ul>{links.map((link) => <li key={keyOf(link)}>
      <a href={linkHref(link)}>{labels?.value?.find((entry) => keyOf(entry) === keyOf(link))?.title ?? `${link.kind} ${link.id.slice(0, 8)}`}</a>
      <button type="button" className="difm-button" aria-label={`Remove ${link.kind} link`}
        onClick={() => onChange({ links: links.filter((entry) => keyOf(entry) !== keyOf(link)) })}>Remove</button>
    </li>)}</ul>}
  </fieldset>;
}
