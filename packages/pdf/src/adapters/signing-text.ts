import type { PDFPageProxy } from 'pdfjs-dist';
import type { PdfSigningSuggestion } from '../signing.js';
import { signingRect } from './signing-geometry.js';

const signatureLabel = /(?<![\p{L}\p{N}])(?:signature|sign\s+here)(?![\p{L}\p{N}])\s*:?\s*_{0,}|(?<![\p{L}\p{N}])x\s*_{3,}/giu;

interface Run { text: string; x: number; end: number; y: number; height: number }

function suggestion({ run, match, page }: { run: Run; match: RegExpMatchArray; page: number }): PdfSigningSuggestion | undefined {
  const { text, x, y, end, height } = run;
  const label = match[0].trim();
  const step = (end - x) / text.length;
  const start = x + (match.index ?? 0) * step;
  const underscore = match[0].indexOf('_');
  const line = underscore >= 0 ? start + step * underscore : start + step * match[0].length + 0.008;
  const left = line < 0.88 ? line : Math.min(start, 0.74);
  const width = Math.max(0.15, underscore < 0 ? 0.24 : (match[0].length - underscore) * step);
  const rect = signingRect({ first: [left, y - Math.max(height * 1.6, 0.03)], second: [left + width, y + height * 0.2] });
  if (rect) return { ...rect, page, source: 'text', label: label.slice(0, 120) };
}

function mergeRun(runs: Run[], run: Run) {
  const previous = runs.at(-1);
  if (previous && Math.abs(previous.y - run.y) < 0.006 && Math.abs(previous.end - run.x) < 0.06) {
    previous.text += ' ' + run.text;
    previous.end = run.end;
    previous.height = Math.max(previous.height, run.height);
  } else runs.push(run);
}

async function textRuns(page: PDFPageProxy) {
  const viewport = page.getViewport({ scale: 1 });
  const { width, height } = viewport;
  const { items } = await page.getTextContent();
  const runs: Run[] = [];
  for (const item of items) {
    if (!('str' in item) || !item.str.trim()) continue;
    const [a, b, , , tx, ty] = item.transform as [number, number, number, number, number, number];
    const scale = Math.hypot(a, b);
    if (!scale) continue;
    const [x, y] = viewport.convertToViewportPoint(tx, ty) as [number, number];
    const [end, endY] = viewport.convertToViewportPoint(tx + a * item.width / scale, ty + b * item.width / scale) as [number, number];
    if (end <= x || Math.abs(endY - y) > (end - x) * 0.1) continue;
    mergeRun(runs, { text: item.str, x: x / width, end: end / width, y: y / height, height: item.height * page.userUnit / height });
  }
  return runs;
}

export async function detectPageSignatures({ page, limit }: { page: PDFPageProxy; limit: number }) {
  const found: PdfSigningSuggestion[] = [];
  for (const run of await textRuns(page)) {
    for (const match of run.text.matchAll(signatureLabel)) {
      const detected = suggestion({ run, match, page: page.pageNumber });
      if (detected) found.push(detected);
      if (found.length >= limit) return found;
    }
  }
  return found;
}
