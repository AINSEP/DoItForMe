import type { useI18n, useT } from '@jini-ai/ui';
import type { ComponentPropsWithRef, ComponentType, DOMAttributes, ReactNode } from 'react';
import type { EditorImageSource } from '@jini-ai/office/docs/tiptap';
import type { ContextEntity, NotesOperations, OfficeCatalogPort, OfficeCommand, OfficeReply, OfficeItem, OfficeKind, SourceRef } from '@difm/contracts';
import type { NoteLink } from '@jini-ai/office/notes';

export type NotesUi = {
  useT: typeof useT;
  useI18n: typeof useI18n;
  useNotesRead: <T>(input: { bridge: NotesOperations; read: () => Promise<T>; live?: boolean }) =>
    { value?: T; error?: string } | undefined;
  useImageSource: (input: { bridge: NotesOperations | undefined }) => EditorImageSource | undefined;
  useRecordId: (input: { route: string }) => string | undefined;
  mutateNote: NotesOperations['mutate'];
  editTaskDraft: NotesOperations['editTaskDraft'];
  notesError: (input: { error: unknown }) => string;
  copySource: (input: { source: SourceRef }) => Promise<{ copied: boolean; reference: string }>;
  linkHref: (link: NoteLink | SourceRef) => string;
  navigate: (href: string) => void;
  pageEntity: (entity: ContextEntity, selected?: boolean) => Record<string, string>;
  Glyph: (props: { name: string; size?: number }) => ReactNode;
  IconButton: ComponentType<Omit<ComponentPropsWithRef<'button'>, 'type'> & { icon: string; label: string }>;
  EmptyState: ComponentType<{ title: string; hint?: string; action?: ReactNode }>;
  PageHeading: ComponentType<{ title: string; actions?: ReactNode }>;
  PageDialog: ComponentType<{ title: string; close: () => void; children: ReactNode }>;
  WorkspaceConfirmation: ComponentType<{
    title: string; body: ReactNode; cancelLabel: string; confirmLabel: string; tone: 'danger'; pending: boolean;
    onCancel: () => void; onConfirm: () => Promise<void>;
  }>;
};

export type OfficeMode = 'all' | 'recent' | 'trash';
export type OfficeDrop = { over: boolean; busy: boolean; error: string; status: string; receive: (files: File[]) => void; handlers: DOMAttributes<HTMLElement> };
export type OfficeListInput = { bridge: OfficeCatalogPort; kind: OfficeKind; mode: OfficeMode; search: string; revision: number };
export type OfficeOpenInput = { id: string; libraryId?: string; onOpen: (id: string) => void };
export type OfficeUi = NotesUi & {
  agentControl: (handle: 'office-search' | 'office-rename-result' | 'office-name' | 'office-dialog-cancel', label: string) => Record<string, string>;
  pageTab: (tab: string) => Record<string, string>;
  describeError: (error: unknown, fallback: string) => string;
  runOffice: <T extends OfficeCommand>(command: T) => Promise<OfficeReply<T>>;
  useOfficeList: (input: OfficeListInput) => { items?: OfficeItem[]; error: string };
  useOpenOffice: (input: OfficeOpenInput) => { item?: OfficeItem; error?: string } | undefined;
  useOfficeDrop: (input: { kind: OfficeKind; changed: () => void }) => OfficeDrop;
  FileDropHint: ComponentType<{ label: string; over: boolean; busy: boolean }>;
  ImportButton: ComponentType<{ label: string; accept: string; busy?: boolean; onFiles: (files: File[]) => void }>;
};
