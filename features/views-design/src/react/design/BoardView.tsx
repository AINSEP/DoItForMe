import { useEffect, useRef, useState } from 'react';
import type { DesignBoard, DesignBridge } from '@difm/contracts';

import { designHash, type AssistantObject, type DesignRequest, type DesignExport, type DesignScreen, type StyleGuide } from '@difm/contracts';
import type { ComponentType } from 'react';
import type { Translate } from '../types.ts';
import { designError } from '../../core/errors.ts';

type BoardUi = {
  t: Translate;
  select(object: AssistantObject): void;
  ask(): void;
  readImage(file: File): Promise<string>;
  download(name: string, base64: string): void;
  exportBoard(input: { boardId: string; format: 'html' | 'react' }): Promise<DesignExport>;
  placeImage(input: Omit<Extract<DesignRequest, { type: 'image-place' }>, 'type'>): Promise<unknown>;
  rename(input: { id: string; title: string }): Promise<unknown>;
  setStyle(input: { boardId: string; style: StyleGuide }): Promise<unknown>;
  Glyph: ComponentType<{ name: string; size: number }>;
  IconButton: ComponentType<{ label: string; icon: string; disabled?: boolean; onClick(): void; 'aria-pressed'?: boolean }>;
  BoardCanvas: ComponentType<{ bridge: DesignBridge; board: DesignBoard; editing: boolean; onSelect(ids: string[]): void; onImage(file: File, position?: { x: number; y: number }): void }>;
  TitleDialog: ComponentType<{ title: string; onClose(): void; onSave(title: string): Promise<void> }>;
  StyleDialog: ComponentType<{ style: StyleGuide; onClose(): void; onSave(style: StyleGuide): Promise<void> }>;
  MarkupDialog: ComponentType<{ bridge: DesignBridge; board: DesignBoard; screen: DesignScreen; onClose(): void }>;
  useSelection: typeof useAssistantSelection;
  useAction: typeof useBoardAction;
  useBoard(bridge: DesignBridge, id: string): { value?: DesignBoard; error: string };
};
type Dialog = 'rename' | 'style' | 'markup' | undefined;
type Action = (label: string, work: () => Promise<string | void>) => void;

export function useBoardAction() {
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

function boardCommands(ui: BoardUi, board: DesignBoard, run: Action) {
  const { t } = ui;
  const exportAs = (format: 'html' | 'react') => run('Could not export the board.', async () => {
    const result = await ui.exportBoard({ boardId: board.id, format });
    if (result.zipBase64) ui.download(result.name, result.zipBase64);
    return t('Saved {name} to Library.', { name: result.name });
  });
  const addImage = (file: File, position?: { x: number; y: number }) => run('Could not add the image.', async () => {
    const dataUrl = await ui.readImage(file);
    await ui.placeImage({ boardId: board.id, source: { dataUrl }, label: file.name.slice(0, 400), onBoard: true, ...(position ? { position } : {}) });
  });
  return { exportAs, addImage };
}

type ToolbarProps = {
  board: DesignBoard; selected: string[]; open: (dialog: Dialog) => void; action: ReturnType<typeof useBoardAction>;
  commands: ReturnType<typeof boardCommands>; ui: BoardUi; editing: boolean; setEditing: (editing: boolean) => void;
};

function BoardToolbar({ board, selected, open, action, commands, editing, setEditing, ui }: ToolbarProps) {
  const { t, Glyph, IconButton } = ui;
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
      <IconButton label={t('Ask the assistant')} icon="sparkling-2-line" onClick={ui.ask} />
    </div>
  </header>;
}

export function useAssistantSelection(board: DesignBoard, selected: readonly string[], select: BoardUi['select']) {
  useEffect(() => {
    const screens = board.screens.filter(({ id }) => selected.includes(id)).slice(0, 24).map(({ id, title }) => ({ id, title }));
    select({ kind: 'design', id: board.id, title: board.title, screens });
  }, [board, selected, select]);
}

function BoardDialogs({ ui, bridge, board, dialog, selected, close }: { ui: BoardUi; bridge: DesignBridge; board: DesignBoard; dialog: Dialog; selected: string[]; close: () => void }) {
  const { TitleDialog, StyleDialog, MarkupDialog } = ui;
  const screen = dialog === 'markup' ? board.screens.find(({ id }) => id === selected[0]) : undefined;
  if (dialog === 'rename') return <TitleDialog title={board.title} onClose={close} onSave={async (title) => { await ui.rename({ id: board.id, title }); }} />;
  if (dialog === 'style') return <StyleDialog style={board.style} onClose={close} onSave={async (style) => { await ui.setStyle({ boardId: board.id, style }); }} />;
  if (screen) return <MarkupDialog bridge={bridge} board={board} screen={screen} onClose={close} />;
  return null;
}

function OpenBoard({ bridge, board, error, ui }: { ui: BoardUi; bridge: DesignBridge; board: DesignBoard; error?: string | undefined }) {
  const { t, BoardCanvas } = ui;
  const [selected, setSelected] = useState<string[]>([]);
  const [dialog, setDialog] = useState<Dialog>();
  const [editing, setEditing] = useState(false);
  const action = ui.useAction();
  const commands = boardCommands(ui, board, action.run);
  ui.useSelection(board, selected, ui.select);
  return <section className="difm-design-board">
    <BoardToolbar ui={ui} board={board} selected={selected} open={setDialog} action={action} commands={commands} editing={editing} setEditing={setEditing} />
    {error && <p role="alert">{t(error)}</p>}
    {!board.screens.length && <p className="difm-design-empty">{t('Ask the assistant to design screens. They appear here as it works.')}</p>}
    <BoardCanvas key={board.id} bridge={bridge} board={board} editing={editing} onSelect={setSelected} onImage={commands.addImage} />
    <BoardDialogs ui={ui} bridge={bridge} board={board} dialog={dialog} selected={selected} close={() => setDialog(undefined)} />
  </section>;
}

export function BoardView({ bridge, id, ui }: { bridge: DesignBridge; id: string; ui: BoardUi }) {
  const { t } = ui;
  const { value: board, error } = ui.useBoard(bridge, id);
  if (!board) return error ? <p role="alert">{t(error)}</p> : <p role="status">{t('Opening board…')}</p>;
  return <OpenBoard ui={ui} bridge={bridge} board={board} error={error} />;
}
