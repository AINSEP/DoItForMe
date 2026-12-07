import { useCallback, useState, type MouseEventHandler, type RefObject } from 'react';
import { useT } from '@jini-ai/ui';
import { Glyph } from '../shared/IconButton.tsx';
import { assistantCorner } from '../../contracts/assistant-context.ts';
import { invoke } from '../bridge.ts';
import { assistantPositionKey, rememberAssistantPosition } from '../../features/command-gate/renderer/index.ts';
import { assistantId } from '../shared/ShellChrome.tsx';

const corners = assistantCorner.options;
type Corner = typeof corners[number];
export const assistantShortcut = /Mac|iPhone|iPad/u.test(navigator.platform) ? '⌘K' : 'Ctrl+K';

export function useAssistantCorner() {
  const [corner, setCorner] = useState<Corner>(() => {
    const stored = localStorage.getItem(assistantPositionKey);
    return corners.find((value) => value === stored) ?? 'bottom-right';
  });
  const apply = useCallback((value: Corner) => { rememberAssistantPosition(value); setCorner(value); }, []);
  const move = (corner: Corner) => { void invoke('assistant.move', { corner }); };
  return { corner, side: corner.endsWith('left') ? 'left' : 'right', move, apply };
}

function moveByKey(event: React.KeyboardEvent, placement: ReturnType<typeof useAssistantCorner>, button: RefObject<HTMLButtonElement | null>) {
  if (!event.altKey || !['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) return;
  event.preventDefault();
  const off = corners.indexOf(placement.corner);
  const next = { ArrowUp: off % 2, ArrowDown: 2 + off % 2, ArrowLeft: off & 2, ArrowRight: (off & 2) + 1 };
  placement.move(corners[next[event.key as keyof typeof next]]!);
  requestAnimationFrame(() => button.current?.focus());
}

/** The page bar and FAB share the dock state. Alt+arrow repositions the launcher and the dock. */
export function AssistantLauncher({ button, open, toggle, placement, floating = false }: {
  floating?: boolean; button: RefObject<HTMLButtonElement | null>; open: boolean; toggle: MouseEventHandler<HTMLButtonElement>; placement: ReturnType<typeof useAssistantCorner>;
}) {
  const t = useT();
  const label = t(open ? 'Hide assistant' : 'Open assistant');
  return <button ref={button} type="button" className={`difm-icon-button ${floating ? 'difm-assistant-fab' : 'difm-assistant-toggle'}`}
    data-corner={floating ? placement.corner : undefined}
    aria-label={label} title={label + ' (' + assistantShortcut + ')'}
    aria-keyshortcuts="Meta+K Control+K" aria-expanded={open} aria-controls={assistantId}
    onKeyDown={(event) => moveByKey(event, placement, button)} onClick={toggle}>
    <Glyph name="sparkling-2-line" size={16} />
  </button>;
}
