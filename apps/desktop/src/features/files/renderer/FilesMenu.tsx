import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { Glyph } from '../../../renderer/components/ShellChrome.tsx';
import { useDismiss } from './use-dismiss.ts';

export type MenuAction = { id: string; label: string; icon: string; run: () => void; danger?: boolean; disabled?: boolean; hint?: string };
export type MenuSwatches = { id: string; label: string; options: { value: string | null; label: string; checked: boolean }[]; pick: (value: string | null) => void };
export type MenuEntry = MenuAction | MenuSwatches | 'separator';
export type MenuAnchor = { x: number; y: number };

const items = (menu: HTMLElement) => [...menu.querySelectorAll<HTMLButtonElement>('[role^="menuitem"]:not(:disabled)')];

function moveFocus(event: KeyboardEvent<HTMLDivElement>) {
  const list = items(event.currentTarget);
  const index = list.indexOf(document.activeElement as HTMLButtonElement);
  const steps: Record<string, number> = { ArrowDown: index + 1, ArrowUp: index - 1, ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: list.length - 1 };
  if (!(event.key in steps) || !list.length) return;
  event.preventDefault();
  list[(steps[event.key]! + list.length) % list.length]?.focus();
}

/** Keeps the menu inside the window. */
function usePlacement(anchor: MenuAnchor) {
  const ref = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState(anchor);
  useLayoutEffect(() => {
    const box = ref.current?.getBoundingClientRect();
    if (!box) return;
    setPosition({ x: Math.max(4, Math.min(anchor.x, innerWidth - box.width - 4)), y: Math.max(4, Math.min(anchor.y, innerHeight - box.height - 4)) });
    items(ref.current!)[0]?.focus();
  }, [anchor]);
  return { ref, position };
}

function Swatches({ entry, close }: { entry: MenuSwatches; close: () => void }) {
  return <div className="difm-files-menu-swatches" role="group" aria-label={entry.label}>
    {entry.options.map((option) => <button key={option.value ?? 'none'} type="button" role="menuitemradio" aria-checked={option.checked}
      className="difm-files-swatch" data-color={option.value ?? 'none'} title={option.label} aria-label={option.label}
      onClick={() => { close(); entry.pick(option.value); }} />)}
  </div>;
}

function Item({ entry, close }: { entry: MenuAction; close: () => void }) {
  return <button type="button" role="menuitem" className="difm-files-menu-item" data-danger={entry.danger || undefined} disabled={entry.disabled}
    onClick={() => { close(); entry.run(); }}>
    <Glyph name={entry.icon} size={16} /><span>{entry.label}</span>{entry.hint && <kbd>{entry.hint}</kbd>}
  </button>;
}

/** A right-click menu: arrow keys move, Escape or a click outside closes it. */
export function ContextMenu({ anchor, entries, label, onClose }: { anchor: MenuAnchor; entries: MenuEntry[]; label: string; onClose: () => void }) {
  const { ref, position } = usePlacement(anchor);
  useDismiss(ref, onClose);
  return createPortal(<div ref={ref} role="menu" aria-label={label} className="difm-files-menu" data-menu-panel
    style={{ left: position.x, top: position.y }} onKeyDown={moveFocus} onContextMenu={(event) => event.preventDefault()}>
    {entries.map((entry, index) => entry === 'separator'
      ? <hr key={`separator-${index}`} role="separator" />
      : 'options' in entry ? <Swatches key={entry.id} entry={entry} close={onClose} /> : <Item key={entry.id} entry={entry} close={onClose} />)}
  </div>, document.body);
}
