import type { OcrPage } from '@difm/contracts';

export type ScanExcerpt = {
  page: (input: { id: string; page: number }) => OcrPage | null;
  pages: (input: { id: string }) => { page: number }[];
};

export function ocrExcerpt({ scan, id, maxChars, pages }: {
  scan: ScanExcerpt; id: string; maxChars: number; pages?: number[];
}) {
  const selected = pages ?? scan.pages({ id }).map(({ page }) => page);
  if (!selected.length) return null;
  let text = '';
  for (const page of selected) {
    const data = scan.page({ id, page });
    if (!data) continue;
    text += `${text.length ? '\n\n' : ''}Page ${page}\n${data.text}`;
    if (text.length > maxChars) return { text: text.slice(0, maxChars), truncated: true };
  }
  return { text, truncated: false };
}
