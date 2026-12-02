import type { SidebarMove } from '../../contracts/sidebar.ts';
import type { SidebarRow } from '../nav/sidebar-steps.ts';
import { findDrop, type SidebarDrop } from './sidebar-drop.ts';

/** Pixels the pointer must travel before a press becomes a drag, so ordinary clicks still navigate. */
const dragThreshold = 5;
/** Distance from the sidebar's top or bottom edge where dragging scrolls it. */
const scrollZone = 40;
const maxScrollStep = 14;
/** How far outside the sidebar the pointer may stray before the drop is cancelled. */
const sideSlack = 48;

type Point = { x: number; y: number };
export type DragSessionOptions = {
  root: HTMLElement; element: HTMLElement; row: SidebarRow; label: string; pointerId: number; start: Point;
  onStart: () => void; onEnd: (move: SidebarMove | undefined) => void;
};

function suppressNextClick() {
  const stop = (event: MouseEvent) => { event.preventDefault(); event.stopPropagation(); };
  window.addEventListener('click', stop, { capture: true, once: true });
  setTimeout(() => window.removeEventListener('click', stop, { capture: true }), 0);
}

function createPreview({ row, label, element }: DragSessionOptions) {
  const preview = document.createElement('div');
  preview.className = 'difm-sidebar-drag-preview';
  preview.dataset['kind'] = row.kind;
  const icon = element.querySelector('svg:not(.cms-group-chevron)');
  if (icon) preview.append(icon.cloneNode(true));
  const text = document.createElement('span');
  text.textContent = label;
  preview.append(text);
  preview.setAttribute('aria-hidden', 'true');
  document.body.append(preview);
  return preview;
}

function createLine() {
  const line = document.createElement('div');
  line.className = 'difm-sidebar-drop-line';
  line.setAttribute('aria-hidden', 'true');
  document.body.append(line);
  return line;
}

/** The viewport y of the indicator line for a before/after drop that is within the sidebar's visible area. */
function lineY({ edge, target }: SidebarDrop, bounds: DOMRect) {
  if (edge === 'inside') return;
  const { top, bottom } = target.getBoundingClientRect();
  const y = edge === 'before' ? top - 1 : bottom + 1;
  return y >= bounds.top - 2 && y <= bounds.bottom + 2 ? y : undefined;
}

/** One press on a sidebar row: waits for the drag threshold, then tracks the pointer until release. */
export class SidebarDragSession {
  private dragging = false;
  private drop: SidebarDrop | undefined;
  private preview: HTMLElement | undefined;
  private line: HTMLElement | undefined;
  private frame = 0;
  private point: Point;
  private ended = false;
  private readonly options: DragSessionOptions;

  constructor(options: DragSessionOptions) {
    this.options = options;
    this.point = options.start;
    window.addEventListener('pointermove', this.onMove);
    window.addEventListener('pointerup', this.onUp);
    window.addEventListener('pointercancel', this.onCancel);
    window.addEventListener('keydown', this.onKey, { capture: true });
    window.addEventListener('blur', this.onCancel);
  }

  private onMove = (event: PointerEvent) => {
    if (event.pointerId !== this.options.pointerId) return;
    this.point = { x: event.clientX, y: event.clientY };
    if (!this.dragging) {
      const { start } = this.options;
      if (Math.hypot(this.point.x - start.x, this.point.y - start.y) < dragThreshold) return;
      this.begin();
    }
    event.preventDefault();
    this.update();
  };

  private onUp = (event: PointerEvent) => {
    if (event.pointerId !== this.options.pointerId) return;
    if (this.dragging) suppressNextClick();
    this.finish(this.dragging ? this.drop?.move : undefined);
  };

  private onCancel = () => { this.finish(undefined); };

  private onKey = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || !this.dragging) return;
    event.preventDefault();
    event.stopPropagation();
    this.finish(undefined);
  };

  private begin() {
    const { root, element, pointerId } = this.options;
    this.dragging = true;
    this.preview = createPreview(this.options);
    this.line = createLine();
    element.dataset['sidebarDragging'] = 'true';
    document.documentElement.classList.add('difm-sidebar-dragging');
    window.getSelection()?.removeAllRanges();
    try { root.setPointerCapture(pointerId); } catch { /* The pointer may already be gone. */ }
    this.frame = requestAnimationFrame(this.autoScroll);
    this.options.onStart();
  }

  private update() {
    const { root, row } = this.options;
    const bounds = root.getBoundingClientRect();
    const { x, y } = this.point;
    if (this.preview) this.preview.style.transform = `translate(${x + 12}px, ${y - 14}px)`;
    const inside = x >= bounds.left - sideSlack && x <= bounds.right + sideSlack;
    const drop = inside ? findDrop(root, row, Math.min(Math.max(y, bounds.top), bounds.bottom)) : undefined;
    if (this.drop?.target !== drop?.target) delete this.drop?.target.dataset['sidebarDrop'];
    this.drop = drop;
    this.showIndicator(bounds);
  }

  private showIndicator(bounds: DOMRect) {
    const { line, drop } = this;
    if (!line) return;
    if (drop?.edge === 'inside') drop.target.dataset['sidebarDrop'] = 'inside';
    const y = drop && lineY(drop, bounds);
    line.hidden = y === undefined;
    if (!drop || y === undefined) return;
    const { left, width } = drop.target.getBoundingClientRect();
    line.style.top = `${y}px`;
    line.style.left = `${left}px`;
    line.style.width = `${width}px`;
  }

  private autoScroll = () => {
    const { root } = this.options;
    const { top, bottom } = root.getBoundingClientRect();
    const { y } = this.point;
    const depth = y < top + scrollZone ? y - top - scrollZone : y > bottom - scrollZone ? y - bottom + scrollZone : 0;
    if (depth) {
      const before = root.scrollTop;
      root.scrollTop += Math.max(-maxScrollStep, Math.min(maxScrollStep, Math.round(depth / 3)));
      if (root.scrollTop !== before) this.update();
    }
    this.frame = requestAnimationFrame(this.autoScroll);
  };

  /** Ends the press. Safe to call more than once. */
  finish(move: SidebarMove | undefined) {
    if (this.ended) return;
    this.ended = true;
    window.removeEventListener('pointermove', this.onMove);
    window.removeEventListener('pointerup', this.onUp);
    window.removeEventListener('pointercancel', this.onCancel);
    window.removeEventListener('keydown', this.onKey, { capture: true });
    window.removeEventListener('blur', this.onCancel);
    cancelAnimationFrame(this.frame);
    this.preview?.remove();
    this.line?.remove();
    if (this.drop) delete this.drop.target.dataset['sidebarDrop'];
    delete this.options.element.dataset['sidebarDragging'];
    document.documentElement.classList.remove('difm-sidebar-dragging');
    this.options.onEnd(move);
  }
}
