import { useT } from '@jini-ai/ui';
import type { ComponentProps } from 'react';
import { BoardView as Board, MarkupDialog as Markup, useAssistantSelection, useBoardAction, useMarkupPort } from '@difm/views-design/react';
import type { DesignBridge } from '@difm/contracts';
import { selectAssistantObject } from '../assistant-context.ts';
import { Glyph, IconButton } from '../shared/IconButton.tsx';
import { BoardCanvas } from '../pages/design/BoardCanvas.tsx';
import { captureScreen } from '../pages/design/capture.ts';
import { ScreenDocument, ScreenMarks } from '../pages/design/DevicePreviewFrame.tsx';
import { composeForAssistant, downloadOfficeFile, openOfficeAssistant, requestDesignEffect } from './command-effects.ts';
import { DesignModal, StyleDialog, TitleDialog } from './design-dialogs.tsx';
import { useBoard } from './design-reads.ts';

function readDataUrl(file: File, failure: string) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error(failure));
    reader.readAsDataURL(file);
  });
}

function MarkupDialog({ bridge, ...props }: Omit<ComponentProps<typeof Markup>, 'ui'> & { bridge: DesignBridge }) {
  const t = useT();
  return <Markup {...props} ui={{ t, DesignModal, ScreenDocument, ScreenMarks, useMarkupPort,
    capture: (screen, assets) => captureScreen(screen, assets, { type: 'image/png', viewport: true }),
    readDataUrl: (file) => readDataUrl(file, 'Could not read the marked-up image.'),
    save: (input) => requestDesignEffect(bridge, { type: 'markup-save', ...input }),
    compose: composeForAssistant,
  }} />;
}

export function BoardView(props: Omit<ComponentProps<typeof Board>, 'ui'>) {
  const t = useT();
  const { bridge } = props;
  return <Board {...props} ui={{ t, select: selectAssistantObject, ask: openOfficeAssistant, Glyph, IconButton,
    BoardCanvas, TitleDialog, StyleDialog, MarkupDialog, useBoard, useAction: useBoardAction, useSelection: useAssistantSelection,
    readImage: (file) => readDataUrl(file, 'Could not read the image.'),
    download: (name, base64) => downloadOfficeFile({ name, mime: 'application/zip', bytes: Uint8Array.from(atob(base64), (char) => char.charCodeAt(0)) }),
    exportBoard: (input) => requestDesignEffect(bridge, { type: 'export', ...input }),
    placeImage: (input) => requestDesignEffect(bridge, { type: 'image-place', ...input }),
    rename: (input) => requestDesignEffect(bridge, { type: 'board-rename', ...input }),
    setStyle: (input) => requestDesignEffect(bridge, { type: 'style-set', ...input }),
  }} />;
}
