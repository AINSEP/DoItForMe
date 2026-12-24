import type { SlideContent } from '@difm/contracts';

export type PresentationFile = { name: string; bytes: Uint8Array };
export type PresentationImage = PresentationFile & { mime: string };
/** `saveImages` keeps all the pictures or none, and returns their `LIB:` references in order. */
export type PresentationReader = (input: {
  file: PresentationFile; saveImages: (images: readonly PresentationImage[]) => Promise<string[]>; signal?: AbortSignal;
}) => Promise<{ title: string; slides: SlideContent[]; omitted: number }>;
export type Presentations = {
  /** Reads a Library file. With a chatId, only a file that chat may see. */
  open(input: { reference: string; chatId?: string; approved?: readonly string[] }): Promise<PresentationFile>;
  read: PresentationReader;
  saveImages(images: readonly PresentationImage[], options: { chatId?: string; signal?: AbortSignal }): Promise<string[]>;
};
