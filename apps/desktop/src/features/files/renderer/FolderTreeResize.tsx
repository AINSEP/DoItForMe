import { useT } from '@jini-ai/ui';
import { useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { folderTreeWidth, type FolderTreePreferences } from '../../../contracts/file-layout.ts';
import { folderTreeId } from './FolderTree.tsx';

const { min, max } = folderTreeWidth;
const share = 0.44;

function resizeBounds(handle: HTMLDivElement) {
  const tree = handle.previousElementSibling;
  const width = tree?.getBoundingClientRect().width ?? min;
  const layout = handle.parentElement!;
  const limit = Math.min(max, Math.max(min, Math.floor(layout.clientWidth * share)));
  const direction = getComputedStyle(handle).direction === 'rtl' ? -1 : 1;
  return { width, limit, direction };
}

function clamp(value: number, limit: number) {
  return Math.round(Math.max(min, Math.min(limit, value)));
}

export function useFolderTreeResize({ width, setWidth }: FolderTreePreferences) {
  const t = useT();
  const [draft, setDraft] = useState<number>();
  const drag = useRef<(ReturnType<typeof resizeBounds> & { start: number }) | null>(null);
  const value = draft ?? width;
  const label = t('Resize folder tree');
  const nextWidth = (event: PointerEvent<HTMLDivElement>) => {
    const start = drag.current;
    if (start) return clamp(start.width + (event.clientX - start.start) * start.direction, start.limit);
  };
  const handle = <div className="difm-folders-resize" data-folder-tree-resize role="separator" tabIndex={0} aria-orientation="vertical"
    aria-label={label} title={label} aria-controls={folderTreeId} aria-valuemin={min} aria-valuemax={max} aria-valuenow={value}
    onPointerDown={(event) => {
      if (event.button !== 0 || !event.isPrimary) return;
      const bounds = resizeBounds(event.currentTarget);
      drag.current = { ...bounds, start: event.clientX };
      event.currentTarget.setPointerCapture(event.pointerId);
    }}
    onPointerMove={(event) => {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) setDraft(nextWidth(event));
    }}
    onPointerUp={(event) => {
      const start = drag.current;
      if (!start || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
      const next = nextWidth(event);
      if (next !== undefined && Math.abs(event.clientX - start.start) > 1 && next !== Math.round(start.width)) setWidth(next);
    }}
    onLostPointerCapture={() => { drag.current = null; setDraft(undefined); }}
    onKeyDown={(event) => {
      const { direction, limit, width: shown } = resizeBounds(event.currentTarget);
      const step = event.shiftKey ? 32 : 8;
      const offsets = { ArrowLeft: -step, ArrowRight: step } as Record<string, number | undefined>;
      const offset = offsets[event.key];
      const next = offset !== undefined ? clamp(shown + offset * direction, limit)
        : event.key === 'Home' ? min : event.key === 'End' ? limit : undefined;
      if (next === undefined) return;
      event.preventDefault();
      if (next !== Math.round(shown)) setWidth(next);
    }} />;
  return {
    handle,
    style: { '--folder-tree-width': `${value}px`, '--folder-tree-max-share': `${share * 100}%` } as CSSProperties,
  };
}
