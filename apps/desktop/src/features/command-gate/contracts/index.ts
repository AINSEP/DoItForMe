import type { createWatch, listWatches, pauseWatch, updateWatch, watchId } from '../../../contracts/watches.ts';
import type { WatchList } from '../../../contracts/schedules.ts';
import { z } from 'zod';
import type { PdfBridge } from '../../../contracts/pdf.ts';
import type { PdfSigningBridge } from '../../../contracts/pdf-signing.ts';
import type { ChatFilesBridge } from '../../../contracts/chat-files.ts';
import type { deckCapture, deckGet, deckMarkupSave, deckPresent, SlideDeck, SlideScreenshot } from '../../../contracts/slides.ts';
import type { EditorDownload } from '../../../contracts/embedded-editors.ts';
import { editorExportInput } from '../../../contracts/embedded-editors.ts';
import { assistantCorner } from '../../../contracts/assistant-context.ts';
import type { PhoneRunsBridge } from '../../../contracts/phone-runs.ts';
import type { ainsepStatusInput, AinsepStatus } from '../../../contracts/ainsep-browser.ts';
import type { TasksBridge } from '../../../contracts/tasks.ts';
import type { NotificationPermission, notificationId, testNotificationInput } from '../../../contracts/notifications.ts';
import type { dashboardInput, DashboardSummary } from '../../../contracts/dashboard.ts';
import type { GeminiToolStatus } from '../../../contracts/gemini-tools.ts';
import type { SetupEngine } from '../../../contracts/workspace-setup.ts';
import { openKeysToolId } from '../../../contracts/api-keys.ts';

import type { StickyNote } from '@difm/notes';
import type { StickiesPage, stickiesListInput, stickyCreateInput, stickyId, stickyMoveInput, stickyPatch, stickyWindowBounds } from '../../../contracts/stickies.ts';

export { editorExportInput };
export const assistantMove = z.strictObject({ corner: assistantCorner });

type Operation<F extends (input: never) => Promise<unknown>> = [Parameters<F>[0], Awaited<ReturnType<F>>];

type RendererCommands = {
  'agent.geminiToolsStatus': [Record<string, never>, GeminiToolStatus];
  'agent.setupGeminiTools': [Record<string, never>, GeminiToolStatus];
  'workspace.setup.engines': [Record<string, never>, SetupEngine[]];
  [openKeysToolId]: [Record<string, never>, { opened: boolean }];
  'browser.ainsep_status': [z.input<typeof ainsepStatusInput>, AinsepStatus];
  'assistant.open': [Record<string, never>, unknown];
  'assistant.close': [Record<string, never>, unknown];
  'assistant.move': [z.input<typeof assistantMove>, unknown];
  'assistant.toggle': [Record<string, never>, unknown];
  'navigation.back': [Record<string, never>, unknown];
  'navigation.forward': [Record<string, never>, unknown];
  'chat.saveReferences': Operation<ChatFilesBridge['saveReferences']>;
  'doc.import_files': [{ mode: 'create'; sources: string[] } | { mode: 'append'; sources: string[]; target: { id: string; node?: string; revision: number } }, unknown];
  'deck.open': [z.input<typeof deckGet>, SlideDeck];
  'deck.present': [z.input<typeof deckPresent>, { route: string }];
  'deck.capture': [z.input<typeof deckCapture>, SlideScreenshot];
  'deck.save_markup': [z.input<typeof deckMarkupSave>, { saved: true }];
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
  'stickies.list': [z.input<typeof stickiesListInput>, StickiesPage];
  'stickies.create': [z.input<typeof stickyCreateInput>, StickyNote];
  'stickies.update': [z.input<typeof stickyPatch>, StickyNote];
  'stickies.move': [z.input<typeof stickyMoveInput>, StickyNote];
  'stickies.pin': [z.input<typeof stickyWindowBounds>, StickyNote];
  'stickies.unpin': [z.input<typeof stickyId>, StickyNote];
  'stickies.delete': [z.input<typeof stickyId>, null];
  'stickies.to_todo': [z.input<typeof stickyId>, { id: string; noteId: string }];
};

export const rendererCommandId = z.enum({
  'agent.geminiToolsStatus': 'agent.geminiToolsStatus',
  'agent.setupGeminiTools': 'agent.setupGeminiTools',
  'workspace.setup.engines': 'workspace.setup.engines',
  [openKeysToolId]: openKeysToolId,
  'assistant.open': 'assistant.open',
  'browser.ainsep_status': 'browser.ainsep_status',
  'assistant.close': 'assistant.close',
  'assistant.move': 'assistant.move',
  'assistant.toggle': 'assistant.toggle',
  'navigation.back': 'navigation.back',
  'navigation.forward': 'navigation.forward',
  'chat.saveReferences': 'chat.saveReferences',
  'deck.open': 'deck.open',
  'deck.present': 'deck.present',
  'deck.capture': 'deck.capture',
  'deck.save_markup': 'deck.save_markup',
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
  'stickies.list': 'stickies.list',
  'stickies.create': 'stickies.create',
  'stickies.update': 'stickies.update',
  'stickies.move': 'stickies.move',
  'stickies.pin': 'stickies.pin',
  'stickies.unpin': 'stickies.unpin',
  'stickies.delete': 'stickies.delete',
  'stickies.to_todo': 'stickies.to_todo',
} satisfies { [Id in keyof RendererCommands]: Id });

export const rendererCommandCall = z.strictObject({ id: rendererCommandId, input: z.unknown() });
export type RendererCommandCall = z.input<typeof rendererCommandCall>;
export type Invoke = <Id extends keyof RendererCommands>(id: Id, input: RendererCommands[Id][0]) => Promise<RendererCommands[Id][1]>;
