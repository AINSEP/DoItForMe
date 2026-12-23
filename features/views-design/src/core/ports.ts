import type { CollectionQuery, CollectionSchema, InstalledPackage, RecordMutation, ViewBinding, ViewJson } from '@difm/contracts';

export type ViewFailure = (input: { operation: string; error: unknown }) => void;

export interface ViewRecords {
  get(id: string): CollectionSchema;
  list(): { id: string; schema: CollectionSchema }[];
  create(schema: CollectionSchema): string;
  transaction<T>(apply: () => T): T;
  query(input: CollectionQuery): unknown;
  write(collection: string, input: RecordMutation): unknown;
  row(collection: string, id: string): { values: Record<string, string | number | boolean | null> | null; revision: number; undoRemoves: boolean } | undefined;
}

export type ViewPluginRecord = Pick<InstalledPackage, 'id' | 'version' | 'bundled' | 'enabled' | 'contributions'> & {
  digest?: string; mcpServers: readonly unknown[]; taskTypeIds?: readonly string[]; uiFiles?: Readonly<Record<string, string>>; reviewedPages?: Readonly<Record<string, string>>;
};

export interface ViewPluginPackages {
  ready: Promise<unknown>;
  list(): readonly ViewPluginRecord[];
  get(input: { id: string }): ViewPluginRecord;
  find(input: { id: string }): ViewPluginRecord | undefined;
  toggle(input: { id: string; enabled: boolean }): unknown;
  file(input: { id: string; file: string }): Promise<string>;
}

export type ViewConnector = Extract<ViewBinding['source'], { kind: 'connector' }>;
export type ConnectorReader = (source: ViewConnector, args: Record<string, ViewJson>, signal: AbortSignal) => Promise<unknown>;

export type ImageProcessor = {
  prepare(input: { bytes: Uint8Array; maxSide: number }): Promise<{ bytes: Uint8Array; mime: string; width: number; height: number }>;
  slice(input: { bytes: Uint8Array; part: number; limit: number }): Promise<Uint8Array[] | undefined>;
};
