import { useCallback, useRef, useState, type PointerEvent, type RefObject } from 'react';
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
  return { corner, move, apply };
}

function destination(frame: HTMLElement, { clientX, clientY }: PointerEvent): Corner {
  const { left, top, width, height } = frame.getBoundingClientRect();
  return corners[(clientY > top + height / 2 ? 2 : 0) + (clientX > left + width / 2 ? 1 : 0)]!;
}

function moveByKey(event: React.KeyboardEvent, placement: ReturnType<typeof useAssistantCorner>, button: RefObject<HTMLButtonElement | null>) {
  if (!event.altKey || !['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) return;
  event.preventDefault();
  const off = corners.indexOf(placement.corner);
  const next = { ArrowUp: off % 2, ArrowDown: 2 + off % 2, ArrowLeft: off & 2, ArrowRight: (off & 2) + 1 };
  placement.move(corners[next[event.key as keyof typeof next]]!);
  requestAnimationFrame(() => button.current?.focus());
}

export function AssistantLauncher({ button, open, toggle, placement }: {
  button: RefObject<HTMLButtonElement | null>; open: boolean; toggle: () => void; placement: ReturnType<typeof useAssistantCorner>;
}) {
  const t = useT();
  const start = useRef<{ x: number; y: number }>(null);
  const suppressClick = useRef(false);
  const [drag, setDrag] = useState<{ x: number; y: number }>();
  const label = t(open ? 'Hide assistant' : 'Open assistant');
  return <div className="difm-assistant-strip" data-side={placement.corner.endsWith('left') ? 'left' : 'right'}>
    <button ref={button} type="button" className="difm-assistant-fab" aria-label={label}
      title={label + ' (' + assistantShortcut + ') · ' + t('Drag to move')}
      aria-keyshortcuts="Meta+K Control+K" aria-expanded={open} aria-controls={assistantId}
      onKeyDown={(event) => moveByKey(event, placement, button)}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        suppressClick.current = false;
        start.current = { x: event.clientX, y: event.clientY };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        const origin = start.current;
        if (!origin || Math.hypot(event.clientX - origin.x, event.clientY - origin.y) < 6 && !drag) return;
        suppressClick.current = true;
        setDrag({ x: event.clientX, y: event.clientY });
      }}
      onPointerUp={(event) => {
        start.current = null;
        setDrag(undefined);
        const frame = event.currentTarget.closest<HTMLElement>('.difm-page-frame');
        if (!suppressClick.current || !frame) return;
        placement.move(destination(frame, event));
        requestAnimationFrame(() => button.current?.focus());
      }}
      onPointerCancel={() => { start.current = null; setDrag(undefined); }}
      onClick={() => {
        if (suppressClick.current) { suppressClick.current = false; return; }
        toggle();
      }}>
      <Glyph name={open ? 'close-line' : 'sparkling-2-line'} size={21} />
    </button>
    {drag && <span className="difm-assistant-fab difm-assistant-drag" aria-hidden="true" style={{ left: drag.x, top: drag.y }}>
      <Glyph name="sparkling-2-line" size={21} />
    </span>}
  </div>;
}
