import { useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { RemixIcon as Glyph } from '@jini-ai/ui';
import type { FileFolder } from '@difm/contracts/files';
import { fold, folderLabel, matchFolders, shortPath } from './folder-match.js';
import { catalogFileActionFailure } from '../../core/catalog.js';
import './folder-picker.css';

type Translate = (key: string, values?: Record<string, string | number>) => string;
/** A choice that is not a folder, such as "No folder" or the top level. */
export type FolderChoice = { id: string; label: string };
type Option = { id: string; label: string; detail?: string; path?: string; kind: 'choice' | 'folder' | 'create' };

type PickerProps = {
  folders: readonly FileFolder[]; exclude?: (folder: FileFolder) => boolean; value: string; onChange: (id: string) => void; label: string; t: Translate;
  choices?: readonly FolderChoice[]; create?: (name: string) => Promise<FileFolder>; disabled?: boolean; placeholder?: string;
};
const optionIcons: Record<Option['kind'], string> = { create: 'folder-add-line', folder: 'folder-line', choice: 'folders-line' };

function pickerOptions({ choices, create, exclude, known, query, t }: {
  choices: readonly FolderChoice[]; create: PickerProps['create']; exclude: PickerProps['exclude']; known: readonly FileFolder[]; query: string; t: Translate;
}): Option[] {
  const text = fold(query);
  const extra = choices.filter((choice) => !text || fold(choice.label).includes(text)).map((choice) => ({ ...choice, kind: 'choice' as const }));
  const found = matchFolders(known, query).filter(({ folder }) => !exclude?.(folder)).map(({ folder, path }) => ({
    id: folder.id, label: folder.name, path, detail: path === folder.name ? undefined : shortPath(path.slice(0, -(folder.name.length + 3)), 1),
    kind: 'folder' as const,
  }));
  const name = query.trim();
  const add = create ? [{ id: '\u0000create', kind: 'create' as const, label: name ? t('New folder “{name}”', { name }) : t('New folder…') }] : [];
  return [...extra, ...found, ...add];
}

type KeyState = { open: boolean; creating: boolean; index: number; count: number };

/** The option index an arrow, Home or End key moves to; arrows on a closed list open it at the top. */
function navigate(key: string, { open, index, count }: KeyState): number | undefined {
  if (key === 'ArrowDown' || key === 'ArrowUp') return open ? (index + (key === 'ArrowDown' ? 1 : -1) + count) % Math.max(1, count) : 0;
  if (!open) return undefined;
  if (key === 'Home') return 0;
  return key === 'End' ? count - 1 : undefined;
}

function onPickerKey(event: KeyboardEvent<HTMLInputElement>, state: KeyState, act: { show: (at: number) => void; submit: () => void; close: () => void }) {
  const next = navigate(event.key, state);
  if (next !== undefined) { event.preventDefault(); act.show(next); return; }
  if (!state.open && !state.creating) return;
  if (event.key === 'Enter') { event.preventDefault(); act.submit(); }
  else if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); act.close(); }
}

function useFolderCreate({ create, onChange, t }: Pick<PickerProps, 'create' | 'onChange' | 't'>) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [made, setMade] = useState<FileFolder>();
  const makeFolder = async (name: string, done: () => void) => {
    if (!create || pending) return;
    if (!name.trim()) { setError(t('Type a name for the new folder.')); return; }
    setPending(true);
    setError('');
    try {
      const folder = await create(name.trim());
      setMade(folder);
      onChange(folder.id);
      done();
    } catch (cause) { setError(t(catalogFileActionFailure(cause, 'The folder could not be created.'))); }
    finally { setPending(false); }
  };
  return { pending, error, setError, made, makeFolder };
}

function useFolderPicker({ folders, value, onChange, t, choices = [], create, exclude }: PickerProps) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [creating, setCreating] = useState(false);
  const making = useFolderCreate({ create, onChange, t });
  const { made } = making;
  const known = made && !folders.some((folder) => folder.id === made.id) ? [...folders, made] : folders;
  const chosenPath = value ? folderLabel(known, value) : '';
  const choice = choices.find((entry) => entry.id === value)?.label;
  const selected = choice ?? shortPath(chosenPath);
  const options = useMemo(() => creating ? [] : pickerOptions({ choices, create, exclude, known, query, t }),
    [choices, create, creating, exclude, known, query, t]);
  const index = Math.min(active, Math.max(0, options.length - 1));
  const close = () => { setOpen(false); setQuery(''); setCreating(false); making.setError(''); };
  const choose = (option: Option | undefined) => {
    if (!option) return;
    if (option.kind !== 'create') { onChange(option.id); close(); return; }
    if (query.trim()) void making.makeFolder(query, close);
    else { setCreating(true); setOpen(true); input.current?.focus(); }
  };
  const keyDown = (event: KeyboardEvent<HTMLInputElement>) => onPickerKey(event, { open, creating, index, count: options.length }, {
    show: (at) => { setOpen(true); setActive(at); },
    submit: () => { if (creating) void making.makeFolder(query, close); else choose(options[index]); },
    close,
  });
  const edit = (text: string) => { setQuery(text); setOpen(true); setActive(0); making.setError(''); };
  return { id, input, open, setOpen, setActive, query, edit, creating, pending: making.pending, error: making.error,
    selected, selectedPath: choice ? undefined : chosenPath || undefined, options, index, close, choose, keyDown, expanded: open && !creating };
}

type Picker = ReturnType<typeof useFolderPicker>;
const optionId = (id: string, at: number) => `${id}-option-${at}`;

/** The combobox's ARIA state: the active option, busy while creating, and the error it points at. */
function comboboxAria({ id, expanded, error, pending, options, index }: Picker) {
  return {
    'aria-expanded': expanded, 'aria-controls': `${id}-list`, 'aria-autocomplete': 'list' as const,
    'aria-activedescendant': expanded && options.length ? optionId(id, index) : undefined,
    'aria-busy': pending || undefined, 'aria-invalid': Boolean(error) || undefined, 'aria-describedby': error ? `${id}-error` : undefined,
  };
}

function PickerInput({ picker, disabled, placeholder, t }: { picker: Picker; disabled?: boolean; placeholder?: string; t: Translate }) {
  const { id, creating, pending } = picker;
  return <div className="difm-folder-picker-field">
    <Glyph name={creating ? 'folder-add-line' : 'search-line'} size={16} aria-hidden="true" />
    <input ref={picker.input} id={id} role="combobox" {...comboboxAria(picker)}
      autoComplete="off" spellCheck={false} disabled={disabled || pending} maxLength={120}
      placeholder={creating ? t('New folder name') : placeholder ?? t('Search folders')}
      value={picker.open || creating ? picker.query : picker.selected} title={picker.open || creating ? undefined : picker.selectedPath}
      onFocus={() => { picker.setOpen(true); picker.setActive(0); }}
      onClick={() => picker.setOpen(true)}
      onBlur={() => { if (!pending) picker.close(); }}
      onChange={(event) => picker.edit(event.target.value)}
      onKeyDown={picker.keyDown} />
  </div>;
}

function PickerList({ picker, value, label, t }: { picker: Picker; value: string; label: string; t: Translate }) {
  const { id, options, index, expanded } = picker;
  return <ul id={`${id}-list`} role="listbox" aria-label={label} hidden={!expanded} className="difm-folder-picker-list">
    {options.map((option, at) => <li key={option.id} id={optionId(id, at)} role="option" aria-selected={at === index}
      data-kind={option.kind} data-current={option.id === value || undefined} title={option.path}
      onMouseDown={(event) => event.preventDefault()} onMouseEnter={() => picker.setActive(at)} onClick={() => picker.choose(option)}>
      <Glyph name={optionIcons[option.kind]} size={16} />
      <span className="difm-folder-picker-name">{option.label}</span>
      {option.detail && <small>{option.detail}</small>}
      {option.id === value && <Glyph name="check-line" size={16} aria-label={t('Selected')} />}
    </li>)}
    {expanded && !options.length && <li className="difm-folder-picker-empty" role="presentation">{t('No folders match.')}</li>}
  </ul>;
}

/**
 * Searchable folder combobox: type to filter every folder by name or path, pick with arrows and Enter,
 * or create a folder inline with "New folder…". Reusable wherever something goes into a folder.
 */
export function FolderPicker({ usePicker = useFolderPicker, ...props }: PickerProps & { usePicker?: typeof useFolderPicker }) {
  const picker = usePicker(props);
  const { t, label } = props;
  return <div className="difm-folder-picker" data-open={picker.expanded || undefined}>
    <label htmlFor={picker.id}>{label}</label>
    <PickerInput picker={picker} disabled={props.disabled} placeholder={props.placeholder} t={t} />
    {picker.creating && <p className="difm-folder-picker-hint">{t('Press Enter to create it, or Esc to go back.')}</p>}
    {picker.error && <p id={`${picker.id}-error`} role="alert" className="difm-folder-picker-error">{picker.error}</p>}
    <PickerList picker={picker} value={props.value} label={label} t={t} />
  </div>;
}
