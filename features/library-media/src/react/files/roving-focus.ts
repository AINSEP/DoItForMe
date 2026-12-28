import { useLayoutEffect, useRef, type KeyboardEvent, type RefObject } from 'react';

// How far each key moves among virtual entries laid out `across` to a line. Left and Right only mean a move when
// there is a neighbour beside the entry and the key was not typed in a field.
function target(event: KeyboardEvent, current: number, count: number, across: number) {
  if (event.key === 'Home') return 0;
  if (event.key === 'End') return count - 1;
  const beside = across > 1 && (event.target as HTMLElement).tagName === 'BUTTON' ? 1 : 0;
  const steps: Record<string, number> = { ArrowDown: across, ArrowUp: -across, ArrowRight: beside, ArrowLeft: -beside };
  const step = steps[event.key];
  return step ? Math.max(0, Math.min(count - 1, current + step)) : undefined;
}

export function useRovingFocus({ scroll, visible, count, across, scrollTo }: {
  scroll: RefObject<HTMLDivElement | null>; visible: unknown; count: number; across: number; scrollTo: (index: number) => void;
}) {
  const focus = useRef<number | undefined>(undefined);
  const find = (index: number) => scroll.current?.querySelector<HTMLElement>(`[data-row-index="${index}"] :is([data-virtual-focus], .jini-file-tile)`);
  useLayoutEffect(() => {
    const index = focus.current;
    if (index === undefined) return;
    const entry = find(index);
    if (entry) { entry.focus({ preventScroll: true }); focus.current = undefined; }
  }, [visible]);
  return (event: KeyboardEvent) => {
    const entry = (event.target as HTMLElement).closest<HTMLElement>('[data-row-index]');
    if (!entry || !count) return;
    const index = target(event, Number(entry.dataset.rowIndex), count, across);
    if (index === undefined) return;
    event.preventDefault();
    const button = find(index);
    if (button) button.focus();
    else { focus.current = index; scrollTo(index); }
  };
}

export function useReveal(rows: readonly { id: string }[], reveal: string | undefined, scrollTo: (index: number) => void) {
  useLayoutEffect(() => {
    if (!reveal) return;
    const index = rows.findIndex((row) => row.id === reveal || row.id.endsWith('/' + reveal));
    if (index >= 0) scrollTo(index);
  }, [reveal, rows, scrollTo]);
}
