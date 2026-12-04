import { useCallback, useState, type RefObject } from 'react';
import { useT } from '@jini-ai/ui';
import { Glyph } from './IconButton.tsx';
import { assistantCorner } from '../../contracts/assistant-context.ts';
import { invoke } from '../bridge.ts';
import { assistantPositionKey, rememberAssistantPosition } from '../../features/command-gate/renderer/index.ts';
import { assistantId } from './ShellChrome.tsx';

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

/**
 * The assistant switch lives in the app toolbar, next to notifications, so it never floats over page content.
 * Alt+Left / Alt+Right moves the assistant panel to the other side of the page.
 */
export function AssistantLauncher({ button, open, toggle, placement, hidden }: {
  hidden?: boolean; button: RefObject<HTMLButtonElement | null>; open: boolean; toggle: () => void; placement: ReturnType<typeof useAssistantCorner>;
}) {
  const t = useT();
  const label = t(open ? 'Hide assistant' : 'Open assistant');
  if (hidden) return null;
  return <button ref={button} type="button" className="difm-icon-button difm-assistant-toggle"
    aria-label={label} title={label + ' (' + assistantShortcut + ')'}
    aria-keyshortcuts="Meta+K Control+K" aria-expanded={open} aria-controls={assistantId}
    onKeyDown={(event) => moveByKey(event, placement, button)} onClick={toggle}>
    <Glyph name="sparkling-2-line" size={17} />
  </button>;
}
