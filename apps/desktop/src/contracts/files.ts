import type { FilesBridge as FilesPort } from '@difm/contracts/files';

/** File uploads use the renderer/preload's browser File representation. */
export type FilesBridge = FilesPort<File>;
