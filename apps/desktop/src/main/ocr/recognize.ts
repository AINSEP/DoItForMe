import type { OcrPage } from '../../contracts/ocr.ts';

const wordLimit = 2400;
const textLimit = 24_000;
export function makePage({ page, engine, lines }: Pick<OcrPage, 'page' | 'engine' | 'lines'>): OcrPage {
  const text = lines.map((line) => line.text).join('\n');
  if (text.length > textLimit || lines.reduce((sum, line) => sum + line.words.length, 0) > wordLimit) {
    throw new Error(`Page ${page} exceeds the OCR text limit. Choose a less dense scan.`);
  }
  return { page, engine, text, lines };
}
