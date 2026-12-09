import { usePageHash } from '../shared/page-hash.ts';
import type { ComponentType } from 'react';
import type { CalendarBridge } from '@difm/contracts/calendar';
import { useI18n, useT } from '@jini-ai/ui';
import { agentControl } from '../page-publication.ts';
import { IconButton } from '../shared/IconButton.tsx';
import { DialogForm, WorkspaceDialog } from '../shared/WorkspaceDialog.tsx';
import { usePageSection } from '../components/page-section.ts';
import { pageEntity, pageTab } from '../shared/page-context-marks.ts';

export const calendarUi = { useI18n, useT, usePageSection, IconButton, WorkspaceDialog, DialogForm, agentControl, pageEntity, pageTab, usePageHash };
export type CalendarUi = typeof calendarUi;
export type CalendarPagePorts = {
  ui: CalendarUi; bridge: CalendarBridge; onTasksChanged?: CalendarBridge['onChanged']; onSchedulesChanged?: CalendarBridge['onChanged'];
};
export type CalendarPageModule = { default: ComponentType<CalendarPagePorts> };
