import { lazy, useMemo, type ComponentProps } from 'react';
import { useT } from '@jini-ai/ui';
import { loadEmbeddedEditor, loadEmbeddedWorkbook, type EditorUi, type WorkbookProps } from '@difm/views-design/react';
import type { ViewsBridge } from '@difm/contracts';
import { invoke, readBridge } from '../bridge.ts';
import { pageContextMarks } from './page-context.ts';
import { registerLiveDocument } from '../live-document.ts';
import { clearAssistantObject, focusAssistantDocument, selectAssistantObject } from '../assistant-context.ts';
import { FileTools } from '../components/FileTools.tsx';
import { NumericChart } from '../components/ChatCharts.tsx';
import { Glyph, IconButton } from '../shared/IconButton.tsx';
import { useImageSource } from '../shared/notes.ts';
import { FileDropHint, docsDropLabel, sheetsDropLabel, useOfficeDrop } from './office-drop.ts';
import { downloadOfficeFile, openOfficeAssistant, requestViewEffect } from './command-effects.ts';

const Editor = lazy(loadEmbeddedEditor);
const Workbook = lazy(async () => {
  const [{ EmbeddedWorkbook }, { mountSheetGrid }] = await Promise.all([loadEmbeddedWorkbook(), import('@difm/sheets/univer')]);
  return { default: (props: WorkbookProps) => <EmbeddedWorkbook {...props} mountGrid={mountSheetGrid} /> };
});

function EditorGlyph({ name }: { name: string }) {
  return <Glyph name={name} size={16} />;
}

const useFileDrop: EditorUi['useFileDrop'] = ({ id, node, snapshot, enabled, blocked }) => {
  const library = enabled ? readBridge({ win: window })?.library : undefined;
  const kind = snapshot?.kind ?? 'Document';
  const t = useT();
  const drop = useOfficeDrop({ library, kind, target: snapshot && { id, node, revision: snapshot.revision }, blocked });
  return { ...drop, handlers: library ? drop.handlers : undefined, visible: Boolean(library && snapshot),
    label: t(kind === 'Spreadsheet' ? sheetsDropLabel : docsDropLabel) };
};

function useEditorImages() {
  return useImageSource({ bridge: readBridge({ win: window })?.notes });
}

function useEditorUi(bridge: ViewsBridge) {
  const t = useT();
  const notes = readBridge({ win: window })?.notes;
  const operations = useMemo<Omit<EditorUi, 't'>>(() => ({
    useImageSource: useEditorImages, Glyph, EditorGlyph, IconButton, FileDropHint, FileTools, NumericChart, Workbook, useFileDrop,
    patch: (input) => requestViewEffect(bridge, { type: 'editorPatch', ...input }),
    open: (input) => bridge.request({ type: 'editorOpen', ...input }),
    selection: (input) => bridge.request({ type: 'editorSelection', ...input }),
    onChanged: (listener) => bridge.onChanged({ listener }),
    onNotesChanged: (listener) => notes?.onChanged({ listener }),
    reportSelection: (error) => { console.warn('Could not update the editor selection.', error instanceof Error ? error.name : typeof error); },
    readImageUrl: (url) => invoke('doc.insert_image', { local: { url } }),
    exportFile: (input) => invoke('office.export', input),
    download: downloadOfficeFile,
    registerLiveDocument, focusDocument: focusAssistantDocument, selectObject: selectAssistantObject,
    clearObject: clearAssistantObject, pageEntity: pageContextMarks.entity, ask: openOfficeAssistant,
  }), [bridge, notes]);
  return { ...operations, t };
}

export function EmbeddedEditor({ bridge, ...props }: Omit<ComponentProps<typeof Editor>, 'ui'> & { bridge: ViewsBridge }) {
  return <Editor {...props} ui={useEditorUi(bridge)} />;
}
