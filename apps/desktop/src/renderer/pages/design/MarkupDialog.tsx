import { useT } from '@jini-ai/ui';
import { AnnotationCanvas, type AnnotationCanvasPort, type AnnotationSubmitDetail } from '@jini-ai/canvas/annotation-canvas';
import { useMemo, useRef, useState } from 'react';
import { frameSizes, type DesignBoard, type DesignBridge, type DesignScreen } from '../../../contracts/design.ts';
import { captureScreen } from './capture.ts';
import { DesignModal } from './DesignDialogs.tsx';
import { designError } from './live-design.ts';
import { ScreenDocument, ScreenMarks } from './DevicePreviewFrame.tsx';

const readDataUrl = (file: File) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result));
  reader.onerror = () => reject(new Error('Could not read the marked-up image.'));
  reader.readAsDataURL(file);
});

/** Puts a prepared request in the assistant composer and opens the assistant. */
export function composeForAssistant(text: string) {
  window.dispatchEvent(new Event('difm:office-assist'));
  window.dispatchEvent(new CustomEvent('difm:assistant-compose', { detail: text }));
}

function useMarkupPort({ bridge, board, screen, stage, onDone }: {
  bridge: DesignBridge; board: DesignBoard; screen: DesignScreen; stage: { current: HTMLDivElement | null }; onDone: () => void;
}) {
  const t = useT();
  return useMemo<AnnotationCanvasPort>(() => ({
    captureSnapshot: async () => {
      const assets = new Map(board.assets.map(({ id, dataUrl }) => [id, dataUrl]));
      const { dataUrl, width, height } = await captureScreen(screen, assets, { type: 'image/png', viewport: true });
      return { dataUrl, w: width, h: height };
    },
    captureFrameRect: () => stage.current?.getBoundingClientRect() ?? null,
    onSubmit: async (detail: AnnotationSubmitDetail) => {
      try {
        if (!detail.file) return { ok: false, message: t('Draw on the screen first.') };
        const dataUrl = await readDataUrl(detail.file);
        await bridge.request({ type: 'markup-save', boardId: board.id, screenId: screen.id, dataUrl, note: detail.note });
        composeForAssistant(t('Update the "{title}" screen on the "{board}" board using my markup. Read it with design.screen.capture (boardId {boardId}, screenId {screenId}, markup true).', {
          title: screen.title, board: board.title, boardId: board.id, screenId: screen.id }));
        onDone();
        return { ok: true };
      } catch (problem) { return { ok: false, message: t(designError(problem, 'Could not save the markup.')) }; }
    },
  }), [board, bridge, onDone, screen, stage, t]);
}

/** The owner marks up one screen; the marked image and notes go to the assistant with that screen as context. */
export function MarkupDialog({ bridge, board, screen, onClose }: { bridge: DesignBridge; board: DesignBoard; screen: DesignScreen; onClose: () => void }) {
  const t = useT();
  const stage = useRef<HTMLDivElement>(null);
  const [dock, setDock] = useState<HTMLDivElement | null>(null);
  const port = useMarkupPort({ bridge, board, screen, stage, onDone: onClose });
  const device = frameSizes[screen.frame];
  // The dialog holds the heading, the screen, the markup toolbar under it and the Close row inside the window.
  const scale = Math.min(1, Math.max(320, window.innerHeight - 300) / device.height, 760 / device.width);
  return <DesignModal title={t('Mark up {title}', { title: screen.title })} onClose={onClose} className="is-markup">
    <div className="difm-design-markup-head">
      <h2>{t('Mark up {title}', { title: screen.title })}</h2>
      <p>{t('Draw, box or type on the screen, add a note, then send it to the assistant.')}</p>
    </div>
    <div className="difm-design-markup-stage" ref={stage} style={{ width: device.width * scale, height: device.height * scale }}>
      <AnnotationCanvas active port={port} toolbarHost={dock} onActiveChange={(active) => { if (!active) onClose(); }}>
        <div className="difm-design-frame-inner" style={{ width: device.width, height: device.height, transform: `scale(${scale})` }}>
          <ScreenDocument screen={{ ...screen, width: device.width, height: device.height }} title={screen.title} />
          <ScreenMarks marks={screen.marks} width={device.width} height={device.height} />
        </div>
      </AnnotationCanvas>
    </div>
    <div className="difm-design-markup-dock" ref={setDock} />
    <div className="difm-design-actions"><button type="button" className="difm-button" onClick={onClose}>{t('Close')}</button></div>
  </DesignModal>;
}
