import type { cardInput, triageCard, triageContext, triageList, triageOpen, triageOpenResult, triageOpenSourceResult, triageQueue, triageRefresh, triageReview, triageReviewResult, triageSource, triageUpdate } from '../../../contracts/inbox-triage.ts';
import type { createWatch, listWatches, pauseWatch, updateWatch, watchId } from '../../../contracts/watches.ts';
import type { WatchList } from '../../../contracts/schedules.ts';
import { z } from 'zod';
import type { PdfBridge } from '../../../contracts/pdf.ts';
import type { PdfSigningBridge } from '../../../contracts/pdf-signing.ts';
import type { ChatFilesBridge } from '../../../contracts/chat-files.ts';
import type { deckGet, SlideDeck } from '../../../contracts/slides.ts';
import type { EditorDownload } from '../../../contracts/embedded-editors.ts';
import { editorExportInput } from '../../../contracts/embedded-editors.ts';
import { assistantCorner } from '../../../contracts/assistant-context.ts';
import type { PhoneRunsBridge } from '../../../contracts/phone-runs.ts';
import type { chromeIntegrationPreference } from '../../../contracts/action-modes.ts';
import type { ainsepStatusInput, AinsepStatus } from '../../../contracts/ainsep-browser.ts';
import type { TasksBridge } from '../../../contracts/tasks.ts';
import type { NotificationPermission, notificationId, testNotificationInput } from '../../../contracts/notifications.ts';
import type { dashboardInput, DashboardSummary } from '../../../contracts/dashboard.ts';

export { editorExportInput };
export const assistantMove = z.strictObject({ corner: assistantCorner });

type Operation<F extends (input: never) => Promise<unknown>> = [Parameters<F>[0], Awaited<ReturnType<F>>];

type RendererCommands = {
  'action.chromeIntegration': [z.input<typeof chromeIntegrationPreference>, boolean];
  'browser.ainsep_status': [z.input<typeof ainsepStatusInput>, AinsepStatus];
  'assistant.open': [Record<string, never>, unknown];
  'assistant.close': [Record<string, never>, unknown];
  'assistant.move': [z.input<typeof assistantMove>, unknown];
  'chat.saveReferences': Operation<ChatFilesBridge['saveReferences']>;
  'doc.import_files': [{ mode: 'create'; sources: string[] } | { mode: 'append'; sources: string[]; target: { id: string; node?: string; revision: number } }, unknown];
  'deck.open': [z.input<typeof deckGet>, SlideDeck];
  'dashboard.get': [z.input<typeof dashboardInput>, DashboardSummary];
  'watch.create': [z.input<typeof createWatch>, { runError?: string }];
  'watch.list': [z.input<typeof listWatches>, WatchList];
  'watch.update': [z.input<typeof updateWatch>, unknown];
  'watch.pause': [z.input<typeof pauseWatch>, unknown];
  'watch.delete': [z.input<typeof watchId>, unknown];
  'watch.run_now': [z.input<typeof watchId>, unknown];
  'notification.permission': [Record<string, never>, NotificationPermission];
  'notification.openSettings': [Record<string, never>, { opened: boolean }];
  'notification.test': [z.input<typeof testNotificationInput>, { id: string }];
  'notification.open': [{ id: z.input<typeof notificationId> }, unknown];
  'pdf.signingEdit': Operation<PdfSigningBridge['update']>;
  'pdf.signingAdopt': Operation<PdfSigningBridge['adopt']>;
  'pdf.finish_signing': [Parameters<PdfSigningBridge['finish']>[0], unknown];
  'pdf.export': Operation<PdfBridge['save']>;
  'pdf.set_view': Operation<PdfBridge['view']>;
  'pdf.start_signing': Operation<PdfBridge['startSigning']>;
  'office.export': [z.input<typeof editorExportInput>, EditorDownload];
  'phone.open': Operation<NonNullable<PhoneRunsBridge['open']>>;
  'task.open': Operation<NonNullable<TasksBridge['open']>>;
  'triage.context': [Record<string, never>, z.output<typeof triageContext>];
  'triage.get': [z.input<typeof cardInput>, z.output<typeof triageCard>];
  'triage.list': [z.input<typeof triageList>, z.output<typeof triageQueue>];
  'triage.open': [z.input<typeof triageOpen>, z.output<typeof triageOpenResult>];
  'triage.openSource': [z.input<typeof cardInput>, z.output<typeof triageOpenSourceResult>];
  'triage.refresh': [Record<string, never>, z.output<typeof triageRefresh>];
  'triage.review': [z.input<typeof triageReview>, z.output<typeof triageReviewResult>];
  'triage.source': [z.input<typeof cardInput>, z.output<typeof triageSource>];
  'triage.update': [z.input<typeof triageUpdate>, z.output<typeof triageCard>];
};

export const rendererCommandId = z.enum({
  'action.chromeIntegration': 'action.chromeIntegration',
  'assistant.open': 'assistant.open',
  'browser.ainsep_status': 'browser.ainsep_status',
  'assistant.close': 'assistant.close',
  'assistant.move': 'assistant.move',
  'chat.saveReferences': 'chat.saveReferences',
  'deck.open': 'deck.open',
  'dashboard.get': 'dashboard.get',
  'doc.import_files': 'doc.import_files',
  'watch.create': 'watch.create',
  'watch.list': 'watch.list',
  'watch.update': 'watch.update',
  'watch.pause': 'watch.pause',
  'watch.delete': 'watch.delete',
  'watch.run_now': 'watch.run_now',
  'notification.permission': 'notification.permission',
  'notification.openSettings': 'notification.openSettings',
  'notification.test': 'notification.test',
  'notification.open': 'notification.open',
  'pdf.signingEdit': 'pdf.signingEdit',
  'pdf.signingAdopt': 'pdf.signingAdopt',
  'pdf.finish_signing': 'pdf.finish_signing',
  'pdf.export': 'pdf.export',
  'pdf.set_view': 'pdf.set_view',
  'pdf.start_signing': 'pdf.start_signing',
  'office.export': 'office.export',
  'phone.open': 'phone.open',
  'task.open': 'task.open',
  'triage.context': 'triage.context',
  'triage.get': 'triage.get',
  'triage.list': 'triage.list',
  'triage.open': 'triage.open',
  'triage.openSource': 'triage.openSource',
  'triage.refresh': 'triage.refresh',
  'triage.review': 'triage.review',
  'triage.source': 'triage.source',
  'triage.update': 'triage.update',
} satisfies { [Id in keyof RendererCommands]: Id });

export const rendererCommandCall = z.strictObject({ id: rendererCommandId, input: z.unknown() });
export type RendererCommandCall = z.input<typeof rendererCommandCall>;
export type Invoke = <Id extends keyof RendererCommands>(id: Id, input: RendererCommands[Id][0]) => Promise<RendererCommands[Id][1]>;
