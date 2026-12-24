import type { useI18n, useT } from '@jini-ai/ui';
import type { ComponentType, DOMAttributes } from 'react';
import type { NotesUi } from '@jini-ai/office/notes/react';
import type { ContextEntity, OfficeCatalogPort, OfficeCommand, OfficeReply, OfficeItem, OfficeKind } from '@difm/contracts';

export type OfficeMode = 'all' | 'recent' | 'trash';
export type OfficeDrop = { over: boolean; busy: boolean; error: string; status: string; receive: (files: File[]) => void; handlers: DOMAttributes<HTMLElement> };
export type OfficeListInput = { bridge: OfficeCatalogPort; kind: OfficeKind; mode: OfficeMode; search: string; revision: number };
export type OfficeOpenInput = { id: string; libraryId?: string; onOpen: (id: string) => void };
export type OfficeUi = Omit<NotesUi, 'pageEntity'> & {
  pageEntity: (entity: ContextEntity, selected?: boolean) => Record<string, string>;
  useT: typeof useT;
  useI18n: typeof useI18n;
  agentControl: (handle: 'office-search' | 'office-rename-result' | 'office-name' | 'office-dialog-cancel', label: string) => Record<string, string>;
  pageTab: (tab: string) => Record<string, string>;
  usePageTab: (input: { route: string; ids: readonly string[]; fallback: string }) => { tab: string; onTabChange: (id: string) => void };
  describeError: (error: unknown, fallback: string) => string;
  runOffice: <T extends OfficeCommand>(command: T) => Promise<OfficeReply<T>>;
  useOfficeList: (input: OfficeListInput) => { items?: OfficeItem[]; error: string };
  useOpenOffice: (input: OfficeOpenInput) => { item?: OfficeItem; error?: string } | undefined;
  useOfficeDrop: (input: { kind: OfficeKind; changed: () => void }) => OfficeDrop;
  FileDropHint: ComponentType<{ label: string; over: boolean; busy: boolean }>;
  ImportButton: ComponentType<{ label: string; accept: string; busy?: boolean; onFiles: (files: File[]) => void }>;
};
