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
export type { ChartLibrary, SavedChart } from './playground/ports.ts';

export { ViewsPage, type ViewsUi } from './views/ViewsPage.tsx';
