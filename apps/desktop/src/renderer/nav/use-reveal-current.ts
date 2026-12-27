import { useEffect, type RefObject } from 'react';

/**
 * Scrolls `box` just far enough to show the current page's entry. `scrollIntoView` would also scroll
 * the document, so only the box's own offset is changed.
 */
export function revealCurrent(box: HTMLElement) {
  // The person is holding a section: moving the list would move the drop target under the pointer.
  if (box.querySelector('[data-part="root"][data-dragging]')) return;
  const entry = box.querySelector('a[aria-current="page"]');
  // An entry inside a section the person closed has no box. The section stays closed and the list stays put.
  if (!entry?.getClientRects().length) return;
  const view = box.getBoundingClientRect();
  const at = entry.getBoundingClientRect();
  if (at.top < view.top) box.scrollTop -= view.top - at.top;
  else if (at.bottom > view.bottom) box.scrollTop += at.bottom - view.bottom;
}

/** Follows a change of page, and the first time the entries are there. */
export function useRevealCurrent(box: RefObject<HTMLDivElement | null>, page: string, ready: boolean) {
  useEffect(() => {
    if (!ready) return;
    // The rail can change the row heights in this same update, so measure on the next frame.
    const frame = requestAnimationFrame(() => { if (box.current) revealCurrent(box.current); });
    return () => cancelAnimationFrame(frame);
  }, [box, page, ready]);
}
