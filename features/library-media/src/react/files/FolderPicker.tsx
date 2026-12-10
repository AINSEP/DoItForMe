import { useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { RemixIcon as Glyph } from '@jini-ai/ui';
import type { FileFolder } from '@difm/contracts/files';
import { fold, folderLabel, matchFolders } from './folder-match.js';
import './folder-picker.css';

type Translate = (key: string, values?: Record<string, string | number>) => string;
/** A choice that is not a folder, such as "No folder" or the top level. */
export type FolderChoice = { id: string; label: string };
type Option = { id: string; label: string; detail?: string; kind: 'choice' | 'folder' | 'create' };

/**
 * Searchable folder combobox: type to filter every folder by name or path, pick with arrows and Enter,
 * or create a folder inline with "New folder…". Reusable wherever something goes into a folder.
 */
export function FolderPicker({ folders, value, onChange, label, t, choices = [], create, disabled, placeholder, exclude }: {
  folders: readonly FileFolder[]; exclude?: (folder: FileFolder) => boolean; value: string; onChange: (id: string) => void; label: string; t: Translate;
  choices?: readonly FolderChoice[]; create?: (name: string) => Promise<FileFolder>; disabled?: boolean; placeholder?: string;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [creating, setCreating] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [made, setMade] = useState<FileFolder>();
  const known = made && !folders.some((folder) => folder.id === made.id) ? [...folders, made] : folders;
  const selected = choices.find((choice) => choice.id === value)?.label ?? (value ? folderLabel(known, value) : '');
  const options = useMemo<Option[]>(() => {
    if (creating) return [];
    const text = fold(query);
    const extra = choices.filter((choice) => !text || fold(choice.label).includes(text)).map((choice) => ({ ...choice, kind: 'choice' as const }));
    const found = matchFolders(known, query).filter(({ folder }) => !exclude?.(folder)).map(({ folder, path }) => ({
      id: folder.id, label: folder.name, detail: path === folder.name ? undefined : path, kind: 'folder' as const,
    }));
    const add = create ? [{ id: '\u0000create', kind: 'create' as const,
      label: query.trim() ? t('New folder “{name}”', { name: query.trim() }) : t('New folder…') }] : [];
    return [...extra, ...found, ...add];
  }, [choices, create, creating, exclude, known, query, t]);
  const index = Math.min(active, Math.max(0, options.length - 1));
  const optionId = (at: number) => `${id}-option-${at}`;
  const close = () => { setOpen(false); setQuery(''); setCreating(false); setError(''); };
  const makeFolder = async (name: string) => {
    if (!create || pending) return;
    if (!name.trim()) { setError(t('Type a name for the new folder.')); return; }
    setPending(true);
    setError('');
    try {
      const folder = await create(name.trim());
      setMade(folder);
      onChange(folder.id);
      close();
    } catch (cause) { setError(cause instanceof Error && cause.message ? cause.message : t('The folder could not be created.')); }
    finally { setPending(false); }
  };
  const choose = (option: Option | undefined) => {
    if (!option) return;
    if (option.kind !== 'create') { onChange(option.id); close(); return; }
    if (query.trim()) void makeFolder(query);
    else { setCreating(true); setOpen(true); input.current?.focus(); }
  };
  const keyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) { setOpen(true); setActive(0); return; }
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive((index + step + options.length) % Math.max(1, options.length));
    } else if (event.key === 'Home' && open) { event.preventDefault(); setActive(0); }
    else if (event.key === 'End' && open) { event.preventDefault(); setActive(options.length - 1); }
    else if (event.key === 'Enter') {
      if (!open && !creating) return;
      event.preventDefault();
      if (creating) void makeFolder(query);
      else choose(options[index]);
    } else if (event.key === 'Escape' && (open || creating)) {
      event.preventDefault();
      event.stopPropagation();
      close();
    }
  };
  const expanded = open && !creating;
  return <div className="difm-folder-picker" data-open={expanded || undefined}>
    <label htmlFor={id}>{label}</label>
    <div className="difm-folder-picker-field">
      <Glyph name={creating ? 'folder-add-line' : 'search-line'} size={16} aria-hidden="true" />
      <input ref={input} id={id} role="combobox" aria-expanded={expanded} aria-controls={`${id}-list`} aria-autocomplete="list"
        aria-activedescendant={expanded && options.length ? optionId(index) : undefined} aria-busy={pending || undefined}
        aria-invalid={Boolean(error) || undefined} aria-describedby={error ? `${id}-error` : undefined}
        autoComplete="off" spellCheck={false} disabled={disabled || pending} maxLength={120}
        placeholder={creating ? t('New folder name') : placeholder ?? t('Search folders')}
        value={open || creating ? query : selected}
        onFocus={() => { setOpen(true); setActive(0); }}
        onClick={() => setOpen(true)}
        onBlur={() => { if (!pending) close(); }}
        onChange={(event) => { setQuery(event.target.value); setOpen(true); setActive(0); setError(''); }}
        onKeyDown={keyDown} />
    </div>
    {creating && <p className="difm-folder-picker-hint">{t('Press Enter to create it, or Esc to go back.')}</p>}
    {error && <p id={`${id}-error`} role="alert" className="difm-folder-picker-error">{error}</p>}
    <ul id={`${id}-list`} role="listbox" aria-label={label} hidden={!expanded} className="difm-folder-picker-list">
      {options.map((option, at) => <li key={option.id} id={optionId(at)} role="option" aria-selected={at === index}
        data-kind={option.kind} data-current={option.id === value || undefined}
        onMouseDown={(event) => event.preventDefault()} onMouseEnter={() => setActive(at)} onClick={() => choose(option)}>
        <Glyph name={option.kind === 'create' ? 'folder-add-line' : option.kind === 'folder' ? 'folder-line' : 'folders-line'} size={16} />
        <span className="difm-folder-picker-name">{option.label}</span>
        {option.detail && <small>{option.detail}</small>}
        {option.id === value && <Glyph name="check-line" size={16} aria-label={t('Selected')} />}
      </li>)}
      {expanded && !options.length && <li className="difm-folder-picker-empty" role="presentation">{t('No folders match.')}</li>}
    </ul>
  </div>;
}
