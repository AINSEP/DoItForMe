import type { PresentationSourcePort } from '@difm/contracts';

export type PresentationFile = { name: string; bytes: Uint8Array };
export type PresentationImage = PresentationFile & { mime: string };
export type Presentations = {
  /** Reads a Library file. With a chatId, only a file that chat may see. */
  open(input: { reference: string; chatId?: string; approved?: readonly string[] }): Promise<PresentationFile>;
  /** Parses a PowerPoint file. */
  read: PresentationSourcePort;
  /** Keeps all the pictures or none, and returns their `LIB:` references in order. */
  saveImages(images: readonly PresentationImage[], options: { chatId?: string; signal?: AbortSignal }): Promise<string[]>;
};
