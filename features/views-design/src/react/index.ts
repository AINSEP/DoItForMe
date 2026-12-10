export { Calendar, DateTime, Diff, McpWidget, Timeline } from './views/ViewDisplay.tsx';
export { EffectApproval } from './views/EffectApproval.tsx';
export { PluginPageAccess } from './views/PluginPageAccess.tsx';
export { ImportPage } from './views/PageTransfer.tsx';
export { TemplateUpgrade } from './views/TemplateUpgrade.tsx';
export { ViewForm } from './views/ViewForm.tsx';
export { ColorFields, DialogActions, ShapeFields, StyleDialog, TitleDialog, useSave } from './design/DesignDialogs.tsx';

export const loadDesignPage = () => import('./design/DesignPage.js').then(({ DesignPage }) => ({ default: DesignPage }));

export { PlaygroundPage } from './playground/Playground.tsx';
export { useChartEditor } from './playground/NewChart.tsx';
export { useChartActions } from './playground/SavedCharts.tsx';
export { findSpreadsheets } from './playground/data.ts';
export { chartHash } from './playground/routes.ts';
export type { CanvasCommands, ChartLibrary } from './playground/ports.ts';
export { canvasHash } from './playground/Canvas.tsx';

export { ViewsPage, type ViewsUi } from './views/ViewsPage.tsx';

export { useBoard, useBoardList } from './design/live-design.ts';
export { useSheetFiles, useWorksheetNames } from './playground/chart-queries.ts';
export { useSavedCharts } from './playground/saved-chart-query.ts';
export { OpenChartButton } from './playground/OpenChartButton.tsx';

export { CollectionView } from './views/CollectionView.tsx';
export { EmbeddedSource } from './views/EmbeddedSource.tsx';
export { PageDialog } from './views/PageDialog.tsx';
export { ViewEditor, defaultProps } from './views/ViewEditor.tsx';
export { ViewTable } from './views/ViewTable.tsx';
export { useLiveData, useView, type ViewEvents } from './views/live-data.ts';
export { usePluginPages, useSavedViews } from './views/view-lists.ts';

import './views/views.css';

export { ChatView, useVisible } from './views/ChatView.tsx';
export { CustomPage, type CustomPageUi } from './views/CustomPage.tsx';
export { PluginFullPage, usePluginMount } from './views/PluginFullPage.tsx';
export { PluginWidget, useWidgetMount } from './views/PluginWidget.tsx';
export { BoardView, useAssistantSelection, useBoardAction } from './design/BoardView.tsx';
export { MarkupDialog, useMarkupPort } from './design/MarkupDialog.tsx';
export const loadEmbeddedEditor = () => import('./views/EmbeddedEditor.js');
export const loadEmbeddedWorkbook = () => import('./views/EmbeddedSheet.js');
export type { EditorUi, WorkbookProps } from './views/editor-ports.ts';
