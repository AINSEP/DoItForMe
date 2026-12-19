import type { SortableGroupsProps } from '@jini-ai/ui/sortable/react';
import { useCallback, useEffect, useRef, type RefObject } from 'react';

type OrderChange = SortableGroupsProps['onOrderChange'];

function isSidebarTarget(root: HTMLElement, point: Pick<MouseEvent, 'clientX' | 'clientY'>) {
  const hit = root.ownerDocument.elementsFromPoint(point.clientX, point.clientY)
    .find((element) => !element.closest('.jini-sortable-overlay'));
  const target = hit?.closest(':is([data-part="group"], [data-part="item"])[data-handle]');
  return Boolean(target && root.contains(target));
}

/** Jini can commit the nearest row even when the pointer never landed on a sortable target. */
export function useSidebarDrop(root: RefObject<HTMLDivElement | null>, onOrderChange: OrderChange): OrderChange {
  const rejected = useRef(false);

  useEffect(() => {
    const host = root.current;
    const view = host?.ownerDocument.defaultView;
    if (!host || !view) return;
    let clear: number | undefined;
    const release = (event: MouseEvent | TouchEvent) => {
      if (!host.querySelector('[data-part="root"][data-dragging]')) return;
      const point = 'changedTouches' in event ? event.changedTouches.item(0) : event;
      rejected.current = !point || !isSidebarTarget(host, point);
      // Jini's sensors finish during this release. Later keyboard and menu commands can proceed.
      view.clearTimeout(clear);
      clear = view.setTimeout(() => { rejected.current = false; });
    };
    view.addEventListener('mouseup', release, true);
    view.addEventListener('touchend', release, true);
    return () => {
      view.removeEventListener('mouseup', release, true);
      view.removeEventListener('touchend', release, true);
      view.clearTimeout(clear);
      rejected.current = false;
    };
  }, [root]);

  return useCallback((order, info) => {
    if (!rejected.current) onOrderChange(order, info);
  }, [onOrderChange]);
}
