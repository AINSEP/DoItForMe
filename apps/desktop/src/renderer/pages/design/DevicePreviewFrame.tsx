import { useT } from '@jini-ai/ui';
import { useMemo } from 'react';
import { frameSizes, type DesignScreen, type ScreenMark } from '../../../contracts/design.ts';
import { screenDocument } from './screen-document.ts';
import { useAssets, useScreen } from './screen-store.ts';

function Mark({ mark }: { mark: ScreenMark }) {
  const color = `var(--design-mark-${mark.color ?? 'red'})`;
  const { x, y, width = 0, height = 0 } = mark;
  switch (mark.kind) {
    case 'box': return <rect x={x} y={y} width={width} height={height} rx={10} fill="none" stroke={color} strokeWidth={4} />;
    case 'circle': return <ellipse cx={x + width / 2} cy={y + height / 2} rx={width / 2} ry={height / 2} fill="none" stroke={color} strokeWidth={4} />;
    case 'highlight': return <rect x={x} y={y} width={width} height={height} rx={6} fill={color} opacity={0.22} />;
    case 'arrow': return <line x1={x} y1={y} x2={x + width} y2={y + height} stroke={color} strokeWidth={4} markerEnd="url(#difm-design-arrow)" />;
    case 'note': return null;
  }
}

function NoteMarks({ marks }: { marks: readonly ScreenMark[] }) {
  return <>{marks.filter((mark) => mark.text).map((mark) =>
    <div key={mark.id} className="difm-design-mark-note" style={{ left: mark.x, top: mark.y + (mark.kind === 'note' ? 0 : (mark.height ?? 0) + 8), borderColor: `var(--design-mark-${mark.color ?? 'red'})` }}>{mark.text}</div>)}</>;
}

/** AI marks drawn over a screen, in the screen's own CSS pixels. */
export function ScreenMarks({ marks, width, height }: { marks: readonly ScreenMark[]; width: number; height: number }) {
  if (!marks.length) return null;
  return <div className="difm-design-marks" style={{ width, height }}>
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      <defs><marker id="difm-design-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
        <path d="M0 0L10 5L0 10z" fill="context-stroke" /></marker></defs>
      {marks.map((mark) => <Mark key={mark.id} mark={mark} />)}
    </svg>
    <NoteMarks marks={marks} />
  </div>;
}

/** A static screen document: sandboxed with no scripts and no same-origin access. */
export function ScreenDocument({ screen, title, useScreenAssets = useAssets }: { screen: DesignScreen; title: string; useScreenAssets?: typeof useAssets }) {
  const assets = useScreenAssets();
  const source = useMemo(() => screenDocument(screen, assets), [screen, assets]);
  const { width } = frameSizes[screen.frame];
  return <iframe className="difm-design-document" title={title} sandbox="" srcDoc={source} style={{ width, height: screen.height * width / screen.width }} />;
}

/** Renders a screen inside an Excalidraw embeddable, scaled from device pixels to the element's board size. */
export function DevicePreviewFrame({ id, width, height, useTranslate = useT, useDesignScreen = useScreen }: {
  id: string; width: number; height: number; useTranslate?: typeof useT; useDesignScreen?: typeof useScreen;
}) {
  const t = useTranslate();
  const screen = useDesignScreen(id);
  if (!screen) return <div className="difm-design-frame is-missing">{t('This screen was removed.')}</div>;
  const device = frameSizes[screen.frame];
  const scale = width / device.width;
  const inner = height / scale;
  return <div className={`difm-design-frame is-${screen.frame}`} style={{ width, height, ['--difm-design-scale' as string]: scale }}>
    <div className="difm-design-frame-inner" style={{ width: device.width, height: inner, transform: `scale(${scale})` }}>
      <ScreenDocument screen={{ ...screen, height: inner, width: device.width }} title={screen.title} />
      <ScreenMarks marks={screen.marks} width={device.width} height={inner} />
    </div>
  </div>;
}
