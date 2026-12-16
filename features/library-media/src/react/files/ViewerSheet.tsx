import { RemixIcon, useT } from '@jini-ai/ui';
import { TabBar } from '@jini-ai/ui/tab-strip';
import { useId, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode, type RefObject } from 'react';
import { viewerSheetSizing } from '@difm/contracts';

export type ViewerSheetProps = {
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
  /** `rail` floats a narrow, collapsible panel over the viewer instead of stacking a bottom sheet under it. */
  variant?: 'sheet' | 'rail';
};

const clamp = (percent: number) => Math.max(viewerSheetSizing.min, Math.min(viewerSheetSizing.max, Math.round(percent)));

function useSheetHandle({ open, height, layout, sheet, onOpen, close, onResize }: Pick<ViewerSheetProps, 'open' | 'height' | 'onOpen' | 'onResize'> & {
  layout: RefObject<HTMLDivElement | null>; sheet: RefObject<HTMLElement | null>; close: () => void;
}) {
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
  return { handle, live, toggle };
}

function sheetIcon({ rail, expanded }: { rail: boolean; expanded: boolean }) {
  if (rail) return expanded ? 'arrow-right-s-line' : 'arrow-left-s-line';
  return expanded ? 'arrow-down-s-line' : 'arrow-up-s-line';
}

function SheetBody({ id, expanded, tabs, active, content, t, onSelect }: {
  id: string; expanded: boolean; tabs: ViewerSheetProps['tabs']; active: string; content?: ReactNode;
  t: ReturnType<typeof useT>; onSelect(id: string): void;
}) {
  return <div id={id} className="difm-viewer-sheet-body" hidden={!expanded}>
    {expanded && <>
      <TabBar tabs={[...tabs]} activeId={active} ariaLabel={t('Viewer tools')} onChange={onSelect} />
      <div className="difm-viewer-sheet-tab" role="tabpanel" aria-label={tabs.find(({ id: tab }) => tab === active)?.label}>{content}</div>
    </>}
  </div>;
}

export function ViewerSheet({ open, height, active, tabs, onClose, onOpen, onResize, onSelect, summary, content, children, variant = 'sheet',
  useTHook = useT, useSheetHandleHook = useSheetHandle }: ViewerSheetProps & { useTHook?: typeof useT; useSheetHandleHook?: typeof useSheetHandle }) {
  const t = useTHook();
  const body = useId();
  const layout = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLElement>(null);
  const handle = useRef<HTMLButtonElement>(null);
  const close = () => { onClose(); handle.current?.focus({ preventScroll: true }); };
  const { handle: gestures, live, toggle } = useSheetHandleHook({ open, height, layout, sheet, onOpen, close, onResize });
  const expanded = live === undefined ? open : true;
  const rail = variant === 'rail';
  const toggleLabel = t(expanded ? 'Collapse viewer sheet' : 'Expand viewer sheet');
  const activate = (event: { detail: number }) => { if (rail || event.detail === 0) toggle(); };
  return <div ref={layout} className="difm-viewer-sheet-layout" data-variant={variant} data-open={expanded} onKeyDown={(event) => {
    if (event.key !== 'Escape' || event.defaultPrevented || !open) return;
    event.stopPropagation();
    close();
  }}>
    {children}
    <section ref={sheet} className="difm-viewer-sheet" aria-label={t('Viewer tools')} data-open={expanded} data-variant={variant}
      style={{ '--viewer-sheet-size': (live ?? height) + '%' } as CSSProperties}>
      <div className="difm-viewer-sheet-bar">
        <button type="button" ref={handle} className="difm-icon-button difm-viewer-sheet-handle"
          title={toggleLabel} aria-label={toggleLabel} aria-expanded={expanded} aria-controls={body}
          onClick={activate} {...(rail ? {} : gestures)}>
          <RemixIcon name={sheetIcon({ rail, expanded })} size={18} />
        </button>
        <div className="difm-viewer-sheet-summary">{summary}</div>
      </div>
      <SheetBody id={body} expanded={expanded} tabs={tabs} active={active} content={content} t={t} onSelect={onSelect} />
    </section>
  </div>;
}
