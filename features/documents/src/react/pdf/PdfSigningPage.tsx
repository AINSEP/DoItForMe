import type { DocumentsUi } from '../ports.js';
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent, type RefObject } from 'react';
import { pdfSigningLabels, type PdfSignatureAppearance, type PdfSigningField, type PdfSigningKind, type PdfSigningRect, type PdfSigningSuggestion } from '@difm/pdf';
import { pdfSigningKinds } from '@difm/pdf';
import { SignaturePreview } from './SignatureDialog.js';

export const signingDragType = 'application/x-difm-signing-field';

const sizes: Record<PdfSigningKind, [number, number]> = {
  signature: [0.24, 0.057], initials: [0.12, 0.048], date: [0.18, 0.042],
  name: [0.22, 0.042], text: [0.23, 0.042], checkbox: [0.085, 0.038],
};

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(value, high));

export function boundsFor(kind: PdfSigningKind, x: number, y: number) {
  const [width, height] = sizes[kind];
  return { x: clamp(x, 0, 1 - width), y: clamp(y, 0, 1 - height), width, height };
}

function position({ x, y, width, height }: PdfSigningRect): CSSProperties {
  return { left: x * 100 + '%', top: y * 100 + '%', width: width * 100 + '%', height: height * 100 + '%' };
}

type Gesture = { mode: 'move' | 'resize'; pointer: number; x: number; y: number; width: number; height: number };

function shift({ field, gesture, event }: { field: PdfSigningField; gesture: Gesture; event: PointerEvent }): PdfSigningRect {
  const dx = (event.clientX - gesture.x) / gesture.width;
  const dy = (event.clientY - gesture.y) / gesture.height;
  const { x, y, width, height } = field;
  if (gesture.mode === 'resize') return { x, y, width: clamp(width + dx, 0.01, 1 - x), height: clamp(height + dy, 0.01, 1 - y) };
  return { x: clamp(x + dx, 0, 1 - width), y: clamp(y + dy, 0, 1 - height), width, height };
}

function useFieldGesture({ layer, field, update }: {
  layer: RefObject<HTMLDivElement | null>; field: PdfSigningField; update: (rect: PdfSigningRect) => void;
}) {
  const gesture = useRef<Gesture>(null);
  const [preview, setPreview] = useState<PdfSigningRect>();
  return {
    preview,
    handle: (mode: Gesture['mode']) => ({
      onKeyDown: (event: React.KeyboardEvent<HTMLButtonElement>) => {
        const offsets = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
        const offset = offsets[event.key as keyof typeof offsets];
        if (!offset) return;
        event.preventDefault();
        const [dx, dy] = offset;
        const { x, y, width, height } = field;
        const step = event.shiftKey ? 0.05 : 0.01;
        update(mode === 'move'
          ? { x: clamp(x + dx! * step, 0, 1 - width), y: clamp(y + dy! * step, 0, 1 - height), width, height }
          : { x, y, width: clamp(width + dx! * step, 0.01, 1 - x), height: clamp(height + dy! * step, 0.01, 1 - y) });
      },
      onPointerDown: (event: PointerEvent<HTMLButtonElement>) => {
        if (event.button !== 0 || !layer.current) return;
        const { width, height } = layer.current.getBoundingClientRect();
        if (!width || !height) return;
        gesture.current = { mode, pointer: event.pointerId, x: event.clientX, y: event.clientY, width, height };
        event.currentTarget.setPointerCapture(event.pointerId);
      },
      onPointerMove: (event: PointerEvent<HTMLButtonElement>) => {
        if (gesture.current?.pointer === event.pointerId) setPreview(shift({ field, gesture: gesture.current, event }));
      },
      onPointerUp: (event: PointerEvent<HTMLButtonElement>) => {
        if (gesture.current?.pointer !== event.pointerId) return;
        const rect = shift({ field, gesture: gesture.current, event });
        gesture.current = null;
        setPreview(undefined);
        if (Math.abs(rect.x - field.x) + Math.abs(rect.y - field.y) + Math.abs(rect.width - field.width) + Math.abs(rect.height - field.height) > 0.002) update(rect);
      },
      onLostPointerCapture: () => { gesture.current = null; setPreview(undefined); },
    }),
  };
}

function AppliedValue({ ui, field, appearance }: { field: PdfSigningField; appearance?: PdfSignatureAppearance } & { ui: DocumentsUi }) {
  const { useT } = ui;
  const t = useT();
  const { value, kind } = field;
  if (value?.kind === 'mark') return appearance ? <SignaturePreview ui={ui} appearance={appearance} initials={kind === 'initials'} /> : t('Applied');
  if (value?.kind === 'text') return value.text;
  if (value?.kind === 'checkbox') return value.checked ? '✓' : '☐';
  return t(pdfSigningLabels[kind]);
}

type FieldTabProps = {
  target: { id: string; revision: number }; field: PdfSigningField; appearance?: PdfSignatureAppearance; active: boolean; selected: boolean; busy: boolean;
  layer: RefObject<HTMLDivElement | null>; open: () => void; edit: () => void; update: (rect: PdfSigningRect) => void;
};

function FieldTab({ ui, useFieldGestureHook = useFieldGesture, target, field, appearance, active, selected, busy, layer, open, edit, update }: FieldTabProps & { ui: DocumentsUi; useFieldGestureHook?: typeof useFieldGesture }) {
  const { useT, pageEntity } = ui;
  const t = useT();
  const button = useRef<HTMLButtonElement>(null);
  const { preview, handle } = useFieldGestureHook({ layer, field, update });
  useEffect(() => {
    if (!active || !button.current) return;
    button.current.focus({ preventScroll: true });
    button.current.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [active]);
  const label = t(pdfSigningLabels[field.kind]);
  const editing = !field.value;
  const signer = field.signer || t('You');
  return <div className="difm-sign-tab" {...pageEntity({ kind: 'pdf-field', id: field.id, parentId: target.id,
    page: field.page, revision: target.revision }, selected)} data-active={active} data-completed={Boolean(field.value)} style={position(preview ?? field)}>
    <button type="button" ref={button} className="difm-sign-tab-value" disabled={busy}
      aria-label={t('{label} for {signer}, {value3}{value4}', { label, signer, value3: t(field.required ? 'required' : 'optional'), value4: field.value ? t(', completed') : '' })}
      title={label + ' · ' + signer} onClick={open}><AppliedValue ui={ui} field={field} appearance={appearance} /></button>
    {editing && <>
      <button type="button" title={t('Drag to move')} aria-label={t('Move {label}', { label })} disabled={busy}
        className="difm-sign-move" onClick={(event) => { if (event.detail === 0) edit(); }} {...handle('move')}>⠿</button>
      <button type="button" title={t('Drag to resize')} aria-label={t('Resize {label}', { label })} disabled={busy}
        className="difm-sign-resize" onClick={(event) => { if (event.detail === 0) edit(); }} {...handle('resize')} />
    </>}
  </div>;
}

type PageProps = {
  page: number; target: FieldTabProps['target']; fields: PdfSigningField[]; appearances: Record<string, PdfSignatureAppearance>; suggestions: PdfSigningSuggestion[];
  placement?: PdfSigningKind; active?: string; selected?: string; busy: boolean; canPlace: boolean; signer: string;
  add: (kind: PdfSigningKind, rect: PdfSigningRect) => void; open: (field: PdfSigningField) => void; edit: (field: PdfSigningField) => void;
  update: (field: PdfSigningField, rect: PdfSigningRect) => void;
};

/** Centers the new field on the pointer, so a click or drop lands where the user aimed. */
function placementAt(element: HTMLDivElement, clientX: number, clientY: number, kind: PdfSigningKind) {
  const { left, top, width, height } = element.getBoundingClientRect();
  const [fieldWidth, fieldHeight] = sizes[kind];
  return boundsFor(kind, (clientX - left) / width - fieldWidth / 2, (clientY - top) / height - fieldHeight / 2);
}

export function PdfSigningPage({ ui, page, target, fields, appearances, suggestions, placement, active, selected, busy, canPlace, signer, add, open, edit, update }: PageProps & { ui: DocumentsUi }) {
  const { useT } = ui;
  const t = useT();
  const layer = useRef<HTMLDivElement>(null);
  const placing = canPlace && placement;
  return <div ref={layer} className="difm-sign-layer" role="group" data-placement={Boolean(placement)} data-drop={canPlace}
    aria-label={t('Signing fields on page {page}', { page })}
    onDragOver={(event) => {
      if (!canPlace || !event.dataTransfer.types.includes(signingDragType)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
    }}
    onDrop={(event) => {
      if (!canPlace) return;
      const kind = pdfSigningKinds.find((value) => value === event.dataTransfer.getData(signingDragType));
      if (!kind || (!signer && kind !== 'signature' && kind !== 'initials')) return;
      event.preventDefault();
      add(kind, placementAt(event.currentTarget, event.clientX, event.clientY, kind));
    }}
  >
    {placing && <button className="difm-sign-placement" type="button" aria-label={t('Place on this page')}
      onClick={(event) => {
        if (!layer.current) return;
        const rect = event.detail === 0 ? boundsFor(placing, 0.38, 0.46)
          : placementAt(layer.current, event.clientX, event.clientY, placing);
        add(placing, rect);
      }} />}
    {suggestions.map((suggestion, i) => <span key={i} className="difm-sign-suggestion" style={position(suggestion)} aria-hidden="true" />)}
    {fields.map((field) => <FieldTab ui={ui} key={field.id} target={target} layer={layer} field={field} active={active === field.id} selected={selected === field.id}
      appearance={field.value?.kind === 'mark' ? appearances[field.value.appearanceId] : undefined}
      busy={busy} open={() => open(field)} edit={() => edit(field)} update={(rect) => update(field, rect)} />)}
  </div>;
}
