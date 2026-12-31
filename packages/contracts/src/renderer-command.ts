import type { MemorySummary } from '@difm/memory/model';
import type { BrowserAccess } from './browser-access.js';
import type { StickiesPage, StickyNote, stickiesListInput, stickyCreateInput, stickyId, stickyMoveInput, stickyPatch, stickyWindowBounds } from './stickies.ts';
import type { MemorySnapshot } from './diagnostics-memory.ts';
import type { ViewReply, ViewRequest } from './views.ts';
import type { taskRunInput, taskRunRefreshInput, taskRunReviewInput } from './task-run-input.ts';
import type { MessageDraftView, MessagingSettings } from './messaging.ts';
import type { ChartData, ChartSource, DeckDownload, DeckEditRequest, DeckExportFormat, deckCreate, deckImport } from './slides.ts';
import type { Note, NoteDraft, noteUpdate } from './notes.ts';
import type { OfficeCommand, OfficeItem } from './office.ts';
import type { editTaskDraftInput } from './notes.ts';
import type { RenderCrash } from './diagnostics.ts';
import type { createWatch, listWatches, pauseWatch, updateWatch, watchId } from './task-watches.ts';
import type { WatchList } from './task-schedules.ts';
import { z } from 'zod';
import type { PdfBridge, PdfSigningBridge } from './documents-pdf.ts';
import type { ChatFilesBridge } from './chat-files.ts';
import type { ChoiceAnswer } from './chat-choice.ts';
import type { deckCapture, deckGet, deckMarkupSave, deckPresent, SlideDeck, SlideScreenshot } from './slides.ts';
import type { EditorDownload, ImageUrlResult } from './embedded-editors.ts';
import { editorExportInput } from './embedded-editors.ts';
import { assistantCorner } from './assistant-context.ts';
import type { CanvasCard, SavedChart, canvasAdd, canvasCardId, canvasMove, chartOpenInput, chartSaveInput, chartSearchInput } from './saved-charts.ts';
import type { PhoneRunsBridge } from './phone-runs.ts';
import type { ainsepStatusInput, AinsepStatus } from './ainsep-browser.ts';
import type { TasksBridge } from './task-bridge.ts';
import type { NotificationPermission, notificationId, testNotificationInput, notificationPreferenceUpdate } from './notifications.ts';
import type { dashboardInput, DashboardSummary } from './dashboard.ts';
import type { GeminiToolStatus } from './gemini-tools.ts';
import type { setupEngineQuery } from './chat-engines.ts';
import type { ChatUsage } from './chat-usage.ts';
import type { SetupEngine } from './chat-ports.ts';
import { openKeysToolId } from './api-keys.ts';
import type { mcpSourceId } from './external-mcp.ts';
import type { connectorSearchInput, ConnectorSearchResult } from './connectors.ts';
import type { GoalView, goalClaimInput, goalGetInput, goalIdInput, goalListInput, goalMarkDoneInput, goalResumeInput, goalSetCommandInput } from './task-goals.ts';
import type { learningDecideInput, learningEditInput, learningEventId, learningFeedInput, learningSettingsUpdate, LearningEvent, LearningFeedPage, LearningSettingsState } from './learning.ts';
import type { LoginRedactResult, loginRedact, secretRedact } from './secrets.ts';

import type { SkillGroup, SkillGroupInventory, SkillGroupSave } from './skill-groups.ts';

export { editorExportInput };
export const assistantMove = z.strictObject({ corner: assistantCorner });

type Operation<F extends (input: never) => Promise<unknown>> = [Parameters<F>[0], Awaited<ReturnType<F>>];

type DeckEditOperations = {
  [Action in DeckEditRequest as `deck.${Action['type']}`]: [Omit<Action, 'type'>, SlideDeck];
};

type ViewOperation<Type extends ViewRequest['type'], Discriminated extends boolean = false> =
  [Discriminated extends true ? Extract<ViewRequest, { type: Type }> : Omit<Extract<ViewRequest, { type: Type }>, 'type'>,
    ViewReply<Extract<ViewRequest, { type: Type }>>];
export const appUpdateState = z.strictObject({
  status: z.enum(['unavailable', 'idle', 'checking', 'downloading', 'ready', 'error']),
  version: z.string().nullable(),
});
export type AppUpdateState = z.infer<typeof appUpdateState>;

export type UpdateCheck = {
  status: 'available' | 'current' | 'unpublished' | 'unavailable' | 'limited';
  installed: string;
  latest: string | null;
};

type CanvasPlacement = { id: string; x: number; y: number; w: number; h: number };

export type MemoryRecallSummary = MemorySummary & { recall: { used: number; limit: number } };

type RendererCommands = {
  'app.updateState': [Record<string, never>, AppUpdateState];
  'app.installUpdate': [Record<string, never>, { requested: boolean }];
  'app.checkUpdates': [Record<string, never>, UpdateCheck];
  'diagnostics.page.reload': [Record<string, never>, { requested: true }];
  'diagnostics.memory.get': [{ panelOpen?: boolean }, MemorySnapshot];
  'diagnostics.render.record': [RenderCrash, { id: string }];
  'agent.geminiToolsStatus': [Record<string, never>, GeminiToolStatus];
  'agent.setupGeminiTools': [Record<string, never>, GeminiToolStatus];
  'workspace.setup.engines': [z.input<typeof setupEngineQuery>, SetupEngine[]];
  [openKeysToolId]: [Record<string, never>, { opened: boolean }];
  'browser.ainsep_status': [z.input<typeof ainsepStatusInput>, AinsepStatus];
  'integration.signIn': [z.input<typeof mcpSourceId>, unknown];
  'connector.search': [z.input<typeof connectorSearchInput>, ConnectorSearchResult];
  'assistant.open': [Record<string, never>, unknown];
  'assistant.close': [Record<string, never>, unknown];
  'assistant.move': [z.input<typeof assistantMove>, unknown];
  'assistant.toggle': [Record<string, never>, unknown];
  'navigation.back': [Record<string, never>, unknown];
  'navigation.forward': [Record<string, never>, unknown];
  'chat.saveReferences': Operation<ChatFilesBridge['saveReferences']>;
  'chat.answerChoice': [ChoiceAnswer, { delivered: boolean }];
  'chat.fork': [{ conversationId: string; messageId: string }, { id: string }];
  'chat.usage': [{ conversationId?: string }, ChatUsage];
  'doc.import_files': [{ mode: 'create'; sources: string[] } | { mode: 'append'; sources: string[]; target: { id: string; node?: string; revision: number } }, unknown];
  'doc.insert_image': [{ local: { url: string } }, ImageUrlResult];
  'deck.delete': [{ id: string; revision: number }, { id: string; deleted: true }];
  'deck.open': [z.input<typeof deckGet>, SlideDeck];
  'deck.present': [z.input<typeof deckPresent>, { route: string }];
  'deck.capture': [z.input<typeof deckCapture>, SlideScreenshot];
  'deck.save_markup': [z.input<typeof deckMarkupSave>, { saved: true }];
  'dashboard.get': [z.input<typeof dashboardInput>, DashboardSummary];
  'memory.summary': [Record<string, never>, MemoryRecallSummary];
  'skill.group.list': [Record<string, never>, SkillGroupInventory];
  'skill.group.save': [SkillGroupSave, SkillGroup];
  'skill.group.delete': [{ id: string; expectedRevision: number }, { id: string }];
  'skill.group.restore': [{ id: string }, SkillGroup];
  'learning.feed': [z.input<typeof learningFeedInput>, LearningFeedPage];
  'learning.get': [z.input<typeof learningEventId>, LearningEvent];
  'learning.undo': [z.input<typeof learningEventId>, LearningEvent];
  'learning.undo_group': [z.input<typeof learningEventId>, { undone: number }];
  'learning.edit': [z.input<typeof learningEditInput>, LearningEvent];
  'learning.decide': [z.input<typeof learningDecideInput>, LearningEvent];
  'settings.local_access.get': [Record<string, never>, { localAccess: 'open' | 'locked'; mcpToken?: string }];
  'settings.local_access.set': [{ localAccess: 'open' | 'locked' }, { localAccess: 'open' | 'locked'; mcpToken?: string }];
  'learning.settings.get': [Record<string, never>, LearningSettingsState];
  'learning.settings.set': [z.input<typeof learningSettingsUpdate>, LearningSettingsState];
  'watch.create': [z.input<typeof createWatch>, { runError?: string }];
  'watch.list': [z.input<typeof listWatches>, WatchList];
  'watch.update': [z.input<typeof updateWatch>, unknown];
  'watch.pause': [z.input<typeof pauseWatch>, unknown];
  'watch.delete': [z.input<typeof watchId>, unknown];
  'watch.run_now': [z.input<typeof watchId>, unknown];
  'notification.permission': [Record<string, never>, NotificationPermission];
  'notification.openSettings': [Record<string, never>, { opened: boolean }];
  'messaging.connect': [{ action: 'connect'; id: string; credential: string }, MessagingSettings];
  'messaging.draft.list': [Record<string, never>, { drafts: MessageDraftView[] }];
  'messaging.draft.edit': [{ id: string; revision: number; text: string }, MessageDraftView];
  'messaging.draft.cancel': [{ id: string; revision: number }, MessageDraftView];
  'messaging.pair': [{ action: 'pair'; id: string }, MessagingSettings];
  'messaging.unpair': [{ action: 'unpair'; id: string }, MessagingSettings];
  'messaging.disconnect': [{ action: 'disconnect'; id: string }, MessagingSettings];
  'notification.save': [{ preferences: z.input<typeof notificationPreferenceUpdate> }, void];
  'notification.read': [{ id?: string }, void];
  'notification.retry': [{ id: string }, void];
  'notification.setOpen': [{ open: boolean }, void];
  'notification.acknowledge': [{ action: 'acknowledge'; token: string }, void];
  'chat.openPublicLink': [{ url: string }, void];
  'notification.test': [z.input<typeof testNotificationInput>, { id: string }];
  'notification.open': [{ id: z.input<typeof notificationId> }, unknown];
  'pdf.signingEdit': Operation<PdfSigningBridge['update']>;
  'pdf.signingAdopt': Operation<PdfSigningBridge['adopt']>;
  'pdf.signingRespond': [import('./documents-pdf.js').PdfSignatureResponse, { saved: boolean }];
  'commands.answer': [{ id: string; approved: boolean; browserAccess?: BrowserAccess }, void];
  'files.open_download_folder': [{ id?: string }, boolean];
  'files.back': [z.input<typeof import('./files.ts').backInput>, unknown];
  'pdf.undo_remove_field': [{ id: string; fieldId: string }, unknown];
  'pdf.finish_signing': [Parameters<PdfSigningBridge['finish']>[0], unknown];
  'pdf.export': Operation<PdfBridge['save']>;
  'pdf.fill': [import('./documents-pdf.js').PdfFillDraftInput, import('./documents-pdf.js').PdfFillDraftResult];
  'pdf.set_view': Operation<PdfBridge['view']>;
  'pdf.rotate_pages': [{ id: string; pages: number[]; degrees: 90 | 180 | 270 }, unknown];
  'pdf.reorder_pages': [{ id: string; order: number[] }, unknown];
  'pdf.observe_page': [import('./documents-pdf.js').PdfPageObservation, Awaited<ReturnType<PdfBridge['viewState']>>];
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
  'playground.canvas.list': [Record<string, never>, { columns: number; cards: CanvasCard[] }];
  'playground.canvas.add': [z.input<typeof canvasAdd>, CanvasPlacement];
  'playground.canvas.move': [z.input<typeof canvasMove>, CanvasPlacement];
  'playground.canvas.remove': [z.input<typeof canvasCardId>, { id: string }];
  'playground.canvas.restore': [z.input<typeof canvasCardId>, { id: string }];
  'playground.canvas.undo': [Record<string, never>, { status: 'undone' | 'redone' | 'empty' | 'changed' }];
  'playground.canvas.redo': [Record<string, never>, { status: 'undone' | 'redone' | 'empty' | 'changed' }];
  'visualization.saveCard': [z.input<typeof chartSaveInput>, { id: string; cardId: string }];
  'visualization.search': [z.input<typeof chartSearchInput>, SavedChart[]];
  'visualization.open': [z.input<typeof chartOpenInput>, CanvasPlacement & { savedId: string }];
  'note.create': [NoteDraft, Note];
  'note.update': [z.input<typeof noteUpdate>, Note];
  'note.remove': [{ id: string; revision: number }, null];
  'task.editDraft': [z.input<typeof editTaskDraftInput>, void];
  'view.office': [{ type: 'office'; command: OfficeCommand }, OfficeItem | OfficeItem[]];
  'phone.detail': Operation<PhoneRunsBridge['detail']>;
  'phone.stop': Operation<PhoneRunsBridge['stop']>;
  'phone.decide': Operation<PhoneRunsBridge['decide']>;
  'task.get': Operation<TasksBridge['detail']>;
  'task.delete': Operation<NonNullable<TasksBridge['remove']>>;
  'task.setStep': Operation<TasksBridge['step']>;
  'task.approveDraft': Operation<TasksBridge['approve']>;
  'task.create': Operation<TasksBridge['create']>;
  'task.update': Operation<TasksBridge['update']>;
  'task.saveReference': Operation<TasksBridge['saveReference']>;
  'task.confirmTracker': Operation<TasksBridge['confirmTracker']>;
  'task.run': [z.input<typeof taskRunInput>, unknown];
  'taskRun.refresh': [z.input<typeof taskRunRefreshInput>, unknown];
  'taskRun.review': [z.input<typeof taskRunReviewInput>, unknown];
  'pdf.view_state': Operation<PdfBridge['viewState']>;
  'pdf.rename': Operation<PdfBridge['rename']>;
  'pdf.share': Operation<PdfBridge['share']>;
  'library.delete': [{ id: string }, boolean];
  'library.export': [{ id: string }, boolean];
  'deck.chart': [{ source: ChartSource }, ChartData];
  'deck.image': [{ reference: string }, Uint8Array];
  'deck.create': [z.input<typeof deckCreate>, SlideDeck];
  'deck.import': [z.input<typeof deckImport>, SlideDeck & { omitted?: number }];
  'deck.export': [{ id: string; revision: number; format: DeckExportFormat; slideId?: string }, SlideDeck | DeckDownload];
  'view.create': ViewOperation<'create', true>;
  'view.edit': ViewOperation<'edit', true>;
  'view.save': ViewOperation<'save', true>;
  'view.pin': ViewOperation<'pin'>;
  'view.undo': ViewOperation<'undo'>;
  'view.trash': ViewOperation<'trash', true>;
  'view.pageExport': ViewOperation<'pageExport', true>;
  'view.pageImportReview': ViewOperation<'pageImportReview', true>;
  'view.pageImport': ViewOperation<'pageImport', true>;
  'view.effectDecision': ViewOperation<'effectDecision', true>;
  'page.pluginAccess': ViewOperation<'pluginPageAccess'>;
  'view.templateUpgrade': ViewOperation<'templateUpgrade'>;
  'view.samples.list': [Record<string, never>, { id: string; title: string; purpose: string }[]];
  'view.samples.load': [{ sample: string; save?: boolean }, { id: string; revision: number; title: string; saved: boolean; route: string }];
  'navigation.reload': [Record<string, never>, unknown];
  'goal.get': [z.input<typeof goalGetInput>, GoalView];
  'goal.list': [z.input<typeof goalListInput>, { goals: GoalView[] }];
  'goal.set': [z.input<typeof goalSetCommandInput>, GoalView];
  'goal.check': [z.input<typeof goalIdInput>, GoalView];
  'goal.resume': [z.input<typeof goalResumeInput>, GoalView];
  'goal.cancel': [z.input<typeof goalIdInput>, GoalView];
  'goal.markDone': [z.input<typeof goalMarkDoneInput>, GoalView];
  'goal.claimContinuation': [z.input<typeof goalClaimInput>, { won: false } | { won: true; prompt: string }];
  'secrets.set_redact_in_chat': [z.input<typeof secretRedact>, { id: string; redactInChat: boolean; revision?: number }];
  'logins.set_redact_in_chat': [z.input<typeof loginRedact>, LoginRedactResult];
  // Jini's theming commands. Their shapes belong to @jini-ai/theming, which validates each call.
  'appearance.get': [Record<string, never>, unknown];
  'appearance.set': [object, unknown];
  'appearance.export': [Record<string, never>, unknown];
  'appearance.import': [object, unknown];
  'appearance.remove': [{ id: string }, unknown];
  'appearance.assets': [{ id: string }, unknown];
  'work.setBrowserAccess': [{ kind: 'task' | 'schedule'; id: string; browserAccess: BrowserAccess }, { kind: 'task' | 'schedule'; id: string; browserAccess: BrowserAccess }];
} & DeckEditOperations;

export const rendererCommandId = z.enum({
  'app.updateState': 'app.updateState',
  'app.installUpdate': 'app.installUpdate',
  'app.checkUpdates': 'app.checkUpdates',
  'diagnostics.page.reload': 'diagnostics.page.reload',
  'diagnostics.memory.get': 'diagnostics.memory.get',
  'diagnostics.render.record': 'diagnostics.render.record',
  'agent.geminiToolsStatus': 'agent.geminiToolsStatus',
  'agent.setupGeminiTools': 'agent.setupGeminiTools',
  'workspace.setup.engines': 'workspace.setup.engines',
  [openKeysToolId]: openKeysToolId,
  'assistant.open': 'assistant.open',
  'browser.ainsep_status': 'browser.ainsep_status',
  'integration.signIn': 'integration.signIn',
  'connector.search': 'connector.search',
  'assistant.close': 'assistant.close',
  'assistant.move': 'assistant.move',
  'assistant.toggle': 'assistant.toggle',
  'navigation.back': 'navigation.back',
  'navigation.forward': 'navigation.forward',
  'chat.saveReferences': 'chat.saveReferences',
  'chat.fork': 'chat.fork',
  'chat.usage': 'chat.usage',
  'chat.answerChoice': 'chat.answerChoice',
  'deck.delete': 'deck.delete',
  'deck.open': 'deck.open',
  'deck.present': 'deck.present',
  'deck.capture': 'deck.capture',
  'deck.save_markup': 'deck.save_markup',
  'dashboard.get': 'dashboard.get',
  'memory.summary': 'memory.summary',
  'skill.group.list': 'skill.group.list',
  'skill.group.save': 'skill.group.save',
  'skill.group.delete': 'skill.group.delete',
  'skill.group.restore': 'skill.group.restore',
  'learning.feed': 'learning.feed',
  'learning.get': 'learning.get',
  'learning.undo': 'learning.undo',
  'learning.undo_group': 'learning.undo_group',
  'learning.edit': 'learning.edit',
  'learning.decide': 'learning.decide',
  'settings.local_access.get': 'settings.local_access.get',
  'settings.local_access.set': 'settings.local_access.set',
  'learning.settings.get': 'learning.settings.get',
  'learning.settings.set': 'learning.settings.set',
  'doc.import_files': 'doc.import_files',
  'doc.insert_image': 'doc.insert_image',
  'watch.create': 'watch.create',
  'watch.list': 'watch.list',
  'watch.update': 'watch.update',
  'watch.pause': 'watch.pause',
  'watch.delete': 'watch.delete',
  'watch.run_now': 'watch.run_now',
  'notification.permission': 'notification.permission',
  'notification.openSettings': 'notification.openSettings',
  'notification.test': 'notification.test',
  'messaging.draft.list': 'messaging.draft.list',
  'messaging.draft.edit': 'messaging.draft.edit',
  'messaging.draft.cancel': 'messaging.draft.cancel',
  'messaging.pair': 'messaging.pair',
  'messaging.connect': 'messaging.connect',
  'messaging.unpair': 'messaging.unpair',
  'messaging.disconnect': 'messaging.disconnect',
  'notification.save': 'notification.save',
  'notification.read': 'notification.read',
  'notification.retry': 'notification.retry',
  'notification.setOpen': 'notification.setOpen',
  'notification.acknowledge': 'notification.acknowledge',
  'chat.openPublicLink': 'chat.openPublicLink',
  'notification.open': 'notification.open',
  'pdf.signingEdit': 'pdf.signingEdit',
  'pdf.signingAdopt': 'pdf.signingAdopt',
  'pdf.signingRespond': 'pdf.signingRespond',
  'commands.answer': 'commands.answer',
  'files.open_download_folder': 'files.open_download_folder',
  'files.back': 'files.back',
  'pdf.undo_remove_field': 'pdf.undo_remove_field',
  'pdf.finish_signing': 'pdf.finish_signing',
  'pdf.export': 'pdf.export',
  'pdf.fill': 'pdf.fill',
  'pdf.set_view': 'pdf.set_view',
  'pdf.rotate_pages': 'pdf.rotate_pages',
  'pdf.reorder_pages': 'pdf.reorder_pages',
  'pdf.observe_page': 'pdf.observe_page',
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
  'playground.canvas.list': 'playground.canvas.list',
  'playground.canvas.add': 'playground.canvas.add',
  'playground.canvas.move': 'playground.canvas.move',
  'playground.canvas.remove': 'playground.canvas.remove',
  'playground.canvas.restore': 'playground.canvas.restore',
  'playground.canvas.undo': 'playground.canvas.undo',
  'playground.canvas.redo': 'playground.canvas.redo',
  'visualization.saveCard': 'visualization.saveCard',
  'visualization.search': 'visualization.search',
  'visualization.open': 'visualization.open',
  'note.create': 'note.create',
  'note.update': 'note.update',
  'note.remove': 'note.remove',
  'task.editDraft': 'task.editDraft',
  'view.office': 'view.office',
  'phone.detail': 'phone.detail',
  'phone.stop': 'phone.stop',
  'phone.decide': 'phone.decide',
  'task.get': 'task.get',
  'task.delete': 'task.delete',
  'task.setStep': 'task.setStep',
  'task.approveDraft': 'task.approveDraft',
  'task.create': 'task.create',
  'task.update': 'task.update',
  'task.saveReference': 'task.saveReference',
  'task.confirmTracker': 'task.confirmTracker',
  'task.run': 'task.run',
  'taskRun.refresh': 'taskRun.refresh',
  'taskRun.review': 'taskRun.review',
  'pdf.view_state': 'pdf.view_state',
  'pdf.rename': 'pdf.rename',
  'pdf.share': 'pdf.share',
  'library.delete': 'library.delete',
  'library.export': 'library.export',
  'deck.chart': 'deck.chart',
  'deck.image': 'deck.image',
  'deck.create': 'deck.create',
  'deck.import': 'deck.import',
  'deck.export': 'deck.export',
  'deck.add_slide': 'deck.add_slide',
  'deck.update_slide': 'deck.update_slide',
  'deck.apply_theme': 'deck.apply_theme',
  'deck.rename': 'deck.rename',
  'deck.move_slide': 'deck.move_slide',
  'deck.move_to': 'deck.move_to',
  'deck.remove_slide': 'deck.remove_slide',
  'deck.duplicate_slide': 'deck.duplicate_slide',
  'deck.set_style': 'deck.set_style',
  'deck.undo': 'deck.undo',
  'view.create': 'view.create',
  'view.edit': 'view.edit',
  'view.save': 'view.save',
  'view.pin': 'view.pin',
  'view.undo': 'view.undo',
  'view.trash': 'view.trash',
  'view.pageExport': 'view.pageExport',
  'view.pageImportReview': 'view.pageImportReview',
  'view.pageImport': 'view.pageImport',
  'view.effectDecision': 'view.effectDecision',
  'page.pluginAccess': 'page.pluginAccess',
  'view.templateUpgrade': 'view.templateUpgrade',
  'view.samples.list': 'view.samples.list',
  'view.samples.load': 'view.samples.load',
  'navigation.reload': 'navigation.reload',
  'goal.get': 'goal.get',
  'goal.list': 'goal.list',
  'goal.set': 'goal.set',
  'goal.check': 'goal.check',
  'goal.resume': 'goal.resume',
  'goal.cancel': 'goal.cancel',
  'goal.markDone': 'goal.markDone',
  'goal.claimContinuation': 'goal.claimContinuation',
  'secrets.set_redact_in_chat': 'secrets.set_redact_in_chat',
  'logins.set_redact_in_chat': 'logins.set_redact_in_chat',
  'appearance.get': 'appearance.get',
  'appearance.set': 'appearance.set',
  'appearance.export': 'appearance.export',
  'appearance.import': 'appearance.import',
  'appearance.remove': 'appearance.remove',
  'appearance.assets': 'appearance.assets',
  'work.setBrowserAccess': 'work.setBrowserAccess',
} satisfies { [Id in keyof RendererCommands]: Id });

export const rendererCommandCall = z.strictObject({ id: rendererCommandId, input: z.unknown() });
export type RendererCommandCall = z.input<typeof rendererCommandCall>;
export type Invoke = <Id extends keyof RendererCommands>(id: Id, input: RendererCommands[Id][0]) => Promise<RendererCommands[Id][1]>;
