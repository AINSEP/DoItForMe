import { useMemo, useState, type ChangeEvent } from 'react';
import type { EditorImageSource } from '@jini-ai/office/docs/tiptap';
import type { EditorUi } from './editor-ports.ts';

const problems = {
  https: 'Use an https image address.',
  private: 'That address is not a public one.',
  size: 'The image is larger than 2 MB.',
  type: 'That address is not a PNG, JPEG, GIF or WebP image.',
  unreachable: "Couldn't reach that address.",
};
const uploadLimit = 2_000_000;
const imageReadFailed = 'Could not read the image address.';

function dataBlob(dataUrl: string) {
  const comma = dataUrl.indexOf(',');
  const bytes = Uint8Array.from(atob(dataUrl.slice(comma + 1)), (character) => character.charCodeAt(0));
  return new Blob([bytes], { type: dataUrl.slice(5, dataUrl.indexOf(';')) });
}

function linkReader(read: EditorUi['readImageUrl']) {
  return async (url: string) => {
    // The address stays out of logs and error text, so a failed call reads the same as an unreachable host.
    const result = await read(url).catch((error: unknown) => {
      const kind = error instanceof Error ? error.name : typeof error;
      console.warn(imageReadFailed, kind);
      return { problem: 'unreachable' as const };
    });
    if ('problem' in result) throw new Error(problems[result.problem]);
    return dataBlob(result.image);
  };
}

/** Jini's editor fetches a typed address from the page when `readLink` is missing, so it is always set here. */
export function useDocumentImages({ useImageSource, readImageUrl }: Pick<EditorUi, 'useImageSource' | 'readImageUrl'>): EditorImageSource {
  const library = useImageSource();
  return useMemo(() => ({
    images: library?.images ?? [],
    resolve: library?.resolve ?? (async () => undefined),
    readLink: linkReader(readImageUrl),
  }), [library, readImageUrl]);
}

/** Jini's editor takes an upload of any size. The capture handler runs before the editor's own and keeps 2 MB. */
export function useUploadLimit() {
  const [refused, setRefused] = useState(false);
  const check = (event: ChangeEvent<HTMLElement>) => {
    const input = event.target as HTMLInputElement;
    if (input.type !== 'file' || !input.accept.startsWith('image/')) return;
    const tooLarge = (input.files?.[0]?.size ?? 0) > uploadLimit;
    setRefused(tooLarge);
    if (!tooLarge) return;
    event.stopPropagation();
    input.value = '';
  };
  return { check, issue: refused ? 'Choose a PNG, JPEG, GIF, or WebP image up to 2 MB.' : '' };
}
