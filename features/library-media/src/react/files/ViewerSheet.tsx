import { RemixIcon, useT } from '@jini-ai/ui';
import { TabBar } from '@jini-ai/ui/tab-strip';
import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode, type RefObject } from 'react';
import { viewerSheetSizing } from '@difm/contracts';

export type ViewerSheetProps = {
  /** Overlay sheets keep their bar on the page. Others take no room until a control outside opens them. */
  overlay?: boolean;
  open: boolean;
  height: number;
  active: string;
  tabs: readonly { id: string; label: string }[];
  onClose(): void;
  onOpen(): void;
  onResize(height: number): void;
  onSelect(id: string): void;
  summary?: ReactNode;
  content?: ReactNode;
  children: ReactNode;
};

const clamp = (percent: number) => Math.max(viewerSheetSizing.min, Math.min(viewerSheetSizing.max, Math.round(percent)));

type SheetFrame = { layout: RefObject<HTMLDivElement | null>; grip: RefObject<HTMLButtonElement | null> };

function useSheetClose({ overlay, open, layout, grip, onClose }: Pick<ViewerSheetProps, 'overlay' | 'open' | 'onClose'> & SheetFrame) {
  const opener = useRef<Element | null>(null);
  useEffect(() => { if (open) opener.current = layout.current?.ownerDocument.activeElement ?? null; }, [open, layout]);
  // Only an overlay's handle outlives closing. Otherwise focus goes back to the control that opened the sheet.
  return () => {
    onClose();
    const target = overlay ? grip.current : opener.current;
    if (target && 'focus' in target) (target as HTMLElement).focus({ preventScroll: true });
  };
}

function useSheetHandle({ overlay, open, height, layout, sheet, grip, onOpen, onClose, onResize }: Pick<ViewerSheetProps, 'overlay' | 'open' | 'height' | 'onOpen' | 'onClose' | 'onResize'> & SheetFrame & { sheet: RefObject<HTMLElement | null> }) {
  const close = useSheetClose({ overlay, open, layout, grip, onClose });
  const drag = useRef<{ y: number; start: number; total: number; moved: boolean } | null>(null);
  const [live, setLive] = useState<number>();
  const toggle = open ? close : onOpen;
  const reset = () => { drag.current = null; setLive(undefined); };
  const handle = {
    onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => {
      if (!['ArrowUp', 'ArrowDown'].includes(event.key)) return;
      event.preventDefault();
      if (!open) { if (event.key === 'ArrowUp') onOpen(); return; }
      onResize(clamp(height + (event.key === 'ArrowUp' ? 5 : -5)));
    },
    onPointerDown: (event: PointerEvent<HTMLButtonElement>) => {
      if (event.button !== 0) return;
      const total = layout.current?.clientHeight ?? 0;
      if (!total || !sheet.current) return;
      drag.current = { y: event.clientY, start: open ? height : sheet.current.offsetHeight / total * 100, total, moved: false };
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    onPointerMove: (event: PointerEvent<HTMLButtonElement>) => {
      const state = drag.current;
      if (!state) return;
      const delta = state.y - event.clientY;
      if (!state.moved && Math.abs(delta) < 5) return;
      state.moved = true;
      setLive(clamp(state.start + delta / state.total * 100));
    },
    onPointerUp: (event: PointerEvent<HTMLButtonElement>) => {
      const state = drag.current;
      reset();
      if (!state) return;
      if (!state.moved) { toggle(); return; }
      const size = state.start + (state.y - event.clientY) / state.total * 100;
      if (size < viewerSheetSizing.min - 5) close();
      else onResize(clamp(size));
    },
    onPointerCancel: reset,
    onLostPointerCapture: reset,
  };
  const expanded = open || live !== undefined;
  return { handle, live, toggle, close, expanded, shown: overlay || expanded };
}

/** Keys pressed in the page or the sheet: Escape closes an open sheet first. */
function closeOnEscape(open: boolean, close: () => void) {
  return (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || event.defaultPrevented || !open) return;
    event.stopPropagation();
    close();
  };
}

function SheetBody({ id, expanded, active, tabs, content, tabBar }: Pick<ViewerSheetProps, 'active' | 'tabs' | 'content'> & {
  id: string; expanded: boolean; tabBar?: ReactNode;
}) {
  return <div id={id} className="difm-viewer-sheet-body" hidden={!expanded}>
    {expanded && <>
      {tabBar}
      <div className="difm-viewer-sheet-tab" role="tabpanel" aria-label={tabs.find((tab) => tab.id === active)?.label}>{content}</div>
    </>}
  </div>;
}

export function ViewerSheet({ overlay, open, height, active, tabs, onClose, onOpen, onResize, onSelect, summary, content, children,
  useTHook = useT, useSheetHandleHook = useSheetHandle }: ViewerSheetProps & { useTHook?: typeof useT; useSheetHandleHook?: typeof useSheetHandle }) {
  const t = useTHook();
  const body = useId();
  const layout = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLElement>(null);
  const handle = useRef<HTMLButtonElement>(null);
  const { handle: gestures, live, toggle, close, expanded, shown } = useSheetHandleHook({ overlay, open, height, layout, sheet, grip: handle, onOpen, onClose, onResize });
  const toggleLabel = t(expanded ? 'Collapse viewer sheet' : 'Expand viewer sheet');
  const size = { '--viewer-sheet-size': (live ?? height) + '%' } as CSSProperties;
  // An overlay's bar stays on the page with its own actions. Otherwise the tabs share the row with the arrow.
  const tabBar = <TabBar tabs={[...tabs]} activeId={active} ariaLabel={t('Viewer tools')} onChange={onSelect} />;
  return <div ref={layout} className="difm-viewer-sheet-layout" data-overlay={overlay} style={size} onKeyDown={closeOnEscape(open, close)}>
    {children}
    {shown && <section ref={sheet} className="difm-viewer-sheet" aria-label={t('Viewer tools')} data-open={expanded}>
      <div className="difm-viewer-sheet-bar">
        <button type="button" ref={handle} className="difm-icon-button difm-viewer-sheet-handle"
          title={toggleLabel} aria-label={toggleLabel} aria-expanded={expanded} aria-controls={body}
          onClick={(event) => { if (event.detail === 0) toggle(); }}
          {...gestures}>
          <RemixIcon name={expanded ? 'arrow-down-s-line' : 'arrow-up-s-line'} size={18} />
        </button>
        <div className="difm-viewer-sheet-summary">{overlay ? summary : tabBar}</div>
      </div>
      <SheetBody {...{ id: body, expanded, active, tabs, content }} tabBar={overlay && tabBar} />
    </section>}
  </div>;
}
