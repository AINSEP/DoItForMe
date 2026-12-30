import type { I18nContextValue } from '@jini-ai/ui';
import type { Invoke } from '@difm/contracts/renderer-command';
import type { AssistantObject, ContextEntity, TasksBridge } from '@difm/contracts';
import type { ComponentProps, ComponentPropsWithRef, ComponentType, Provider, ReactNode } from 'react';
import type { LibraryPagePorts } from '../LibraryPage.js';
import type { ScanDialog } from '../ocr/ScanDialog.js';
import type { FileDialogPort } from './CardActions.js';

type IconButtonProps = Omit<ComponentPropsWithRef<'button'>, 'type' | 'title' | 'aria-label'> & {
  label: string; icon: string;
};
export type NewFileKind = 'document' | 'sheet' | 'deck';
type TaskChoice = { id: string; title: string };

export type FilesUi = Pick<LibraryPagePorts, 'FileDropHint' | 'EmptyState'> & {
  invoke: Invoke;
  IconButton: ComponentType<IconButtonProps>;
  ScanDialog: ComponentProps<typeof ScanDialog>['Dialog'];
  Dialog: FileDialogPort;
  /** Holds the element at the end of the tab row that shows the open file's own actions. */
  FileToolsSlot: Provider<HTMLElement | null>;
  FileTools: ComponentType<{ children: ReactNode }>;
  /** Creates an empty file and returns its Files item key. */
  createFile: (input: { kind: NewFileKind; title: string }) => Promise<string>;
  LinkedDocument?: ComponentType<{ id: string }>;
  useFormats: () => { t: I18nContextValue['t']; locale: string; number: (value: number) => string };
  useTaskChoices: (input: { bridge: Pick<TasksBridge, 'onChanged'> | undefined; read: () => Promise<TaskChoice[]> | undefined }) =>
    { data?: TaskChoice[]; error: string };
  pageContext: {
    entity: (entity: ContextEntity, selected?: boolean) => Record<string, string>;
    tab: (tab: string) => Record<string, string>;
    folderTree: (width: number) => Record<string, number>;
  };
  selectAssistantObject: (object: AssistantObject) => void;
  clearAssistantObject: (id: string, kind: AssistantObject['kind']) => void;
  copyReference: (id: string) => Promise<string>;
};
