import type { OcrWord } from '@difm/contracts';

const bound = (value: number) => Math.max(0, Math.min(1, value));

export function boundedWord(word: OcrWord): OcrWord[] {
  const { text, left, top, right, bottom, confidence } = word;
  const box = { left: bound(left), top: bound(top), right: bound(right), bottom: bound(bottom) };
  return text.trim() && box.right > box.left && box.bottom > box.top ? [{ text: text.trim(), ...box, ...(confidence === undefined ? {} : { confidence: bound(confidence) }) }] : [];
}
