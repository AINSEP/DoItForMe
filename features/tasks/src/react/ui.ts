import type { EventTaskSource } from '../core/event-links/types.ts';
import type { I18nContextValue, RemixIcon, useI18n, useT } from '@jini-ai/ui';
import type { ComponentPropsWithRef, ComponentType, FormEventHandler, ReactNode } from 'react';
import type { ActionReviewPage, ActionReviewQuery, ActionReviewView, ContextEntity, DesktopAgentSummary, LibraryPort, NotesOperations, PluginCatalogs,
  SourceRef, TaskArtifact, TaskLocation, TasksBridge, PhoneRunsBridge, taskRunInput, taskRunRefreshInput, taskRunReviewInput, createWatch, listWatches, pauseWatch, updateWatch, watchId } from '@difm/contracts';
import type { WatchList } from '@difm/contracts';
import type { GoalView, goalIdInput, goalMarkDoneInput, goalResumeInput, goalSetCommandInput } from '@difm/contracts';
import type { z } from 'zod';

export type Translate = I18nContextValue['t'];
export type InventoryBridge = {
  listAgents: () => Promise<DesktopAgentSummary[]>;
  rescanAgents: () => Promise<DesktopAgentSummary[]>;
  onAgentsChanged?: (input: { listener: (agents: DesktopAgentSummary[]) => void }) => () => void;
};
export type TaskLibrary = LibraryPort<File>;
export type ActionReviewBridge = NotesOperations & {
  listReview: (input: ActionReviewQuery) => Promise<ActionReviewPage>;
  inspectReview: (input: ActionReviewView) => Promise<void>;
  decide: (input: { id: string; approve: boolean }) => Promise<{ taskId: string | null }>;
  onChanged: (input: { listener: () => void }) => () => void;
};
/** Matches the desktop IconButton: it is always type="button", so a form submits from an onClick, not type="submit". */
type IconButtonProps = Omit<ComponentPropsWithRef<'button'>, 'type' | 'title' | 'aria-label'> & { label: string; icon: string };
type Operation<F extends (input: never) => Promise<unknown>> = [Parameters<F>[0], Awaited<ReturnType<F>>];
type TaskCommandMap = {
  'work.setBrowserAccess': [{ kind: 'schedule'; id: string; browserAccess: import('@difm/contracts').BrowserAccess }, unknown];
  'phone.detail': Operation<PhoneRunsBridge['detail']>;
  'phone.stop': Operation<PhoneRunsBridge['stop']>;
  'phone.decide': Operation<PhoneRunsBridge['decide']>;
  'task.get': [{ id: string }, Awaited<ReturnType<TasksBridge['detail']>> & { eventSource?: EventTaskSource }];
  'task.delete': Operation<NonNullable<TasksBridge['remove']>>;
  'task.setStep': Operation<TasksBridge['step']>;
  'task.approveDraft': Operation<TasksBridge['approve']>;
  'task.create': Operation<TasksBridge['create']>;
  'task.update': Operation<TasksBridge['update']>;
  'task.saveReference': Operation<TasksBridge['saveReference']>;
  'task.confirmTracker': Operation<TasksBridge['confirmTracker']>;
  'goal.get': [{ subject: { kind: 'task'; taskId: string } }, GoalView];
  'goal.set': [z.input<typeof goalSetCommandInput>, GoalView];
  'goal.check': [z.input<typeof goalIdInput>, GoalView];
  'goal.resume': [z.input<typeof goalResumeInput>, GoalView];
  'goal.cancel': [z.input<typeof goalIdInput>, GoalView];
  'goal.markDone': [z.input<typeof goalMarkDoneInput>, GoalView];
  'task.run': [z.input<typeof taskRunInput>, unknown];
  'taskRun.refresh': [z.input<typeof taskRunRefreshInput>, unknown];
  'taskRun.review': [z.input<typeof taskRunReviewInput>, unknown];
  'task.open': [TaskLocation, { href: string }];
  'phone.open': [{ id?: string }, { href: string }];
  'watch.create': [z.input<typeof createWatch>, { runError?: string }];
  'watch.list': [z.input<typeof listWatches>, WatchList];
  'watch.update': [z.input<typeof updateWatch>, unknown];
  'watch.pause': [z.input<typeof pauseWatch>, unknown];
  'watch.run_now': [z.input<typeof watchId>, unknown];
  'watch.delete': [z.input<typeof watchId>, unknown];
};
type OnChanged = Pick<TasksBridge, 'onChanged'>;

/** Renderer host contributions are props. No desktop singletons, sibling views, or hook provider. */
export interface TaskUi {
  Button: ComponentType<{ children: ReactNode; variant: 'secondary'; className?: string; disabled?: boolean; onPress: () => void }>;
  useT: typeof useT;
  useI18n: typeof useI18n;
  ConfirmDialog: ComponentType<{ open: boolean; title: string; confirmLabel: string; cancelLabel: string;
    pending: boolean; onCancel(): void; onConfirm(): void }>;
  useFormats: () => { t: Translate; locale: string; number: (value: number, options?: Intl.NumberFormatOptions) => string;
    date: (value: Date | number, options?: Intl.DateTimeFormatOptions) => string };
  usePluginText: (catalogs?: PluginCatalogs) => Translate;
  pluginTranslator: (catalogs: PluginCatalogs | undefined, i18n: Pick<I18nContextValue, 'locale' | 't'>) => Translate;
  useTaskQuery: <T>(input: { bridge: OnChanged | undefined; read: () => Promise<T> | undefined }) =>
    { data: T | undefined; previousData: T | undefined; error: string; refresh: () => void; retry: () => void };
  useTaskAction: () => { busy: boolean; error: string; run: (input: { work: () => Promise<void> }) => void };
  usePageHash: () => string;
  useNotificationParameter: (input: { key: 'task' | 'run' | 'phoneRun' | 'notification' }) => string | undefined;
  usePageTab: (input: { route: string; ids: readonly string[]; fallback: string }) => { tab: string; onTabChange: (id: string) => void };
  useAgentInventory: (input: { bridge: InventoryBridge | undefined }) => { agents: DesktopAgentSummary[]; loading: boolean };
  useNotesRead: <T>(input: { bridge: NotesOperations; read: () => Promise<T> }) => { value?: T; error?: string } | undefined;
  requestSchedule: <T>(bridge: import('@difm/contracts').SchedulesBridge, input: z.input<typeof import('@difm/contracts').scheduleAction>) => Promise<T>;
  invoke: <K extends keyof TaskCommandMap>(id: K, input: TaskCommandMap[K][0]) => Promise<TaskCommandMap[K][1]>;
  replacePageHash: (hash: string) => void;
  pageEntity: (entity: ContextEntity, selected?: boolean) => Record<string, string | boolean>;
  pageTab: (tab: string) => Record<string, string>;
  agentControl: (handle: 'task-edit' | 'task-due-date' | 'task-edit-cancel', label: string) => Record<string, string>;
  diagnostic: (message: string, t: Translate, number?: (value: number) => string) => string;
  notesError: (input: { error: unknown }) => string;
  linkHref: (link: SourceRef | { kind: 'task'; id: string }) => string;
  reviewReference: (input: { id: string }) => string;
  Glyph: typeof RemixIcon;
  IconButton: ComponentType<IconButtonProps>;
  DatePicker: ComponentType<{ date: string; onSelect: (date: string) => void; disabled?: boolean }>;
  ActionRunModes: ComponentType;
  StickiesBoard: ComponentType<{ focusId?: string }>;
  TabBar: ComponentType<{ tabs: readonly { id: string; label: string }[]; active: string;
    select: (id: string) => void; group: string; label: string }>;
  TabPanel: ComponentType<{ group: string; active: string; children: ReactNode }>;
  PriorityIndicator: ComponentType<{ value?: string }>;
  PriorityField: ComponentType<{ name: string; value?: string }>;
  PageHeading: ComponentType<{ title: string; description?: string; actions?: ReactNode }>;
  EmptyState: ComponentType<{ title: string; hint?: string; action?: ReactNode }>;
  Disclosure: ComponentType<{ label?: string; children: ReactNode; defaultOpen?: boolean; className?: string }>;
  DialogForm: ComponentType<{ children: ReactNode; actions: ReactNode; onSubmit: FormEventHandler<HTMLFormElement> }>;
  WorkspaceDialog: ComponentType<{ title: string; size?: 'small' | 'medium' | 'large' | 'wide'; pending?: boolean;
    onClose: () => void; children: ReactNode; iconClose?: boolean; closeLabel?: string }>;
  WorkspaceConfirmation: ComponentType<{ title: string; body: ReactNode; cancelLabel?: string; confirmLabel: string;
    tone?: 'danger' | 'warning'; pending?: boolean; onCancel: () => void; onConfirm: () => void | Promise<void> }>;
  RecordBacklinks: ComponentType<{ kind: 'task'; id: string }>;
  TaskArtifactContent: ComponentType<{ artifact: TaskArtifact }>;
  TaskFieldValue: ComponentType<{ field: string; value: string }>;
  TaskFiles: ComponentType<{ library: TaskLibrary; taskId: string }>;
}
