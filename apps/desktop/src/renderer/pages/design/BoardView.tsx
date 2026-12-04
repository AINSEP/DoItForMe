import { useT } from '@jini-ai/ui';
import { useEffect, useRef, useState } from 'react';
import type { DesignBoard, DesignBridge } from '../../../contracts/design.ts';
import { selectAssistantObject } from '../../assistant-context.ts';
import { Glyph, IconButton } from '../../components/IconButton.tsx';
import { BoardCanvas } from './BoardCanvas.tsx';
import { StyleDialog, TitleDialog } from './DesignDialogs.tsx';
import { designError, useBoard } from './live-design.ts';
import { MarkupDialog } from './MarkupDialog.tsx';
import { designHash } from './routes.ts';

type Dialog = 'rename' | 'style' | 'markup' | undefined;
type Action = (label: string, work: () => Promise<string | void>) => void;

function useBoardAction() {
  const [status, setStatus] = useState<{ text: string; error?: boolean }>();
  const [busy, setBusy] = useState(false);
  const run: Action = (fallback, work) => {
    if (busy) return;
    setBusy(true);
    setStatus(undefined);
    work().then((text) => setStatus(text ? { text } : undefined))
      .catch((problem: unknown) => setStatus({ text: designError(problem, fallback), error: true }))
      .finally(() => setBusy(false));
  };
  return { status, busy, run };
}

function download(name: string, base64: string) {
  const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/zip' }));
  const link = Object.assign(document.createElement('a'), { href: url, download: name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const readFile = (file: File) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result));
  reader.onerror = () => reject(new Error('Could not read the image.'));
  reader.readAsDataURL(file);
});

function useBoardCommands(bridge: DesignBridge, board: DesignBoard, run: Action) {
  const t = useT();
  const exportAs = (format: 'html' | 'react') => run('Could not export the board.', async () => {
    const result = await bridge.request({ type: 'export', boardId: board.id, format });
    if (result.zipBase64) download(result.name, result.zipBase64);
    return t('Saved {name} to Library.', { name: result.name });
  });
  const addImage = (file: File, position?: { x: number; y: number }) => run('Could not add the image.', async () => {
    const dataUrl = await readFile(file);
    await bridge.request({ type: 'image-place', boardId: board.id, source: { dataUrl }, label: file.name.slice(0, 400), onBoard: true, ...(position ? { position } : {}) });
  });
  return { exportAs, addImage };
}

type ToolbarProps = {
  board: DesignBoard; selected: string[]; open: (dialog: Dialog) => void; action: ReturnType<typeof useBoardAction>;
  commands: ReturnType<typeof useBoardCommands>; editing: boolean; setEditing: (editing: boolean) => void;
};

function BoardToolbar({ board, selected, open, action, commands, editing, setEditing }: ToolbarProps) {
  const t = useT();
  const file = useRef<HTMLInputElement>(null);
  const { exportAs, addImage } = commands;
  return <header className="difm-design-toolbar">
    <div className="difm-design-toolbar-title">
      <a className="difm-icon-button" href={designHash()} title={t('All boards')} aria-label={t('All boards')}><Glyph name="arrow-left-line" size={16} /></a>
      <h1>{board.title}</h1>
      <IconButton label={t('Rename board')} icon="edit-line" onClick={() => open('rename')} />
    </div>
    {action.status && <p className="difm-design-status" role={action.status.error ? 'alert' : 'status'}>{t(action.status.text)}</p>}
    <div className="difm-design-actions">
      <IconButton label={t('Style guide')} icon="palette-line" onClick={() => open('style')} />
      <IconButton label={t('Add image')} icon="image-add-line" disabled={action.busy} onClick={() => file.current?.click()} />
      <input ref={file} type="file" hidden accept="image/png,image/jpeg,image/webp,image/gif" onChange={(event) => {
        const picked = event.currentTarget.files?.[0];
        event.currentTarget.value = '';
        if (picked) addImage(picked);
      }} />
      <IconButton label={selected.length === 1 ? t('Mark up the selected screen') : t('Select one screen to mark it up')} icon="mark-pen-line" disabled={selected.length !== 1} onClick={() => open('markup')} />
      <IconButton label={t('Export HTML to Library')} icon="html5-line" disabled={action.busy || !board.screens.length} onClick={() => exportAs('html')} />
      <IconButton label={t('Export React to Library')} icon="reactjs-line" disabled={action.busy || !board.screens.length} onClick={() => exportAs('react')} />
      <IconButton label={editing ? t('Stop editing by hand') : t('Edit by hand')} icon="pencil-ruler-2-line" aria-pressed={editing}
        onClick={() => setEditing(!editing)} />
      <IconButton label={t('Ask the assistant')} icon="sparkling-2-line" onClick={() => window.dispatchEvent(new Event('difm:office-assist'))} />
    </div>
  </header>;
}

function useAssistantSelection(board: DesignBoard, selected: readonly string[]) {
  useEffect(() => {
    const screens = board.screens.filter(({ id }) => selected.includes(id)).slice(0, 24).map(({ id, title }) => ({ id, title }));
    selectAssistantObject({ kind: 'design', id: board.id, title: board.title, screens });
  }, [board, selected]);
}

function BoardDialogs({ bridge, board, dialog, selected, close }: { bridge: DesignBridge; board: DesignBoard; dialog: Dialog; selected: string[]; close: () => void }) {
  const screen = dialog === 'markup' ? board.screens.find(({ id }) => id === selected[0]) : undefined;
  if (dialog === 'rename') return <TitleDialog title={board.title} onClose={close} onSave={async (title) => { await bridge.request({ type: 'board-rename', id: board.id, title }); }} />;
  if (dialog === 'style') return <StyleDialog style={board.style} onClose={close} onSave={async (style) => { await bridge.request({ type: 'style-set', boardId: board.id, style }); }} />;
  if (screen) return <MarkupDialog bridge={bridge} board={board} screen={screen} onClose={close} />;
  return null;
}

function OpenBoard({ bridge, board, error }: { bridge: DesignBridge; board: DesignBoard; error?: string | undefined }) {
  const t = useT();
  const [selected, setSelected] = useState<string[]>([]);
  const [dialog, setDialog] = useState<Dialog>();
  const [editing, setEditing] = useState(false);
  const action = useBoardAction();
  const commands = useBoardCommands(bridge, board, action.run);
  useAssistantSelection(board, selected);
  return <section className="difm-design-board">
    <BoardToolbar board={board} selected={selected} open={setDialog} action={action} commands={commands} editing={editing} setEditing={setEditing} />
    {error && <p role="alert">{t(error)}</p>}
    {!board.screens.length && <p className="difm-design-empty">{t('Ask the assistant to design screens. They appear here as it works.')}</p>}
    <BoardCanvas key={board.id} bridge={bridge} board={board} editing={editing} onSelect={setSelected} onImage={commands.addImage} />
    <BoardDialogs bridge={bridge} board={board} dialog={dialog} selected={selected} close={() => setDialog(undefined)} />
  </section>;
}

export function BoardView({ bridge, id }: { bridge: DesignBridge; id: string }) {
  const t = useT();
  const { value: board, error } = useBoard(bridge, id);
  if (!board) return error ? <p role="alert">{t(error)}</p> : <p role="status">{t('Opening board…')}</p>;
  return <OpenBoard bridge={bridge} board={board} error={error} />;
}
