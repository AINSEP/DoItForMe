import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import fontkit from '@pdf-lib/fontkit';
import { PDFDocument } from 'pdf-lib';

const require = createRequire(import.meta.url);
const fontSize = 11;

export async function createTextPdf(text: string) {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const font = await doc.embedFont(await readFile(require.resolve('dejavu-fonts-ttf/ttf/DejaVuSans.ttf')), { subset: true });
  let page = doc.addPage([612, 792]);
  let y = 744;
  const draw = (line: string) => {
    if (y < 48) { page = doc.addPage([612, 792]); y = 744; }
    if (line) page.drawText(line, { x: 48, y, font, size: fontSize });
    y -= 16;
  };
  for (const paragraph of text.split(/\r?\n/u)) {
    let line = '';
    for (const word of paragraph.split(/\s+/u)) {
      const next = line ? line + ' ' + word : word;
      if (font.widthOfTextAtSize(next, fontSize) <= 516) { line = next; continue; }
      if (line) draw(line);
      line = '';
      for (const char of word) {
        if (font.widthOfTextAtSize(line + char, fontSize) > 516) { draw(line); line = ''; }
        line += char;
      }
    }
    draw(line);
  }
  return doc.save();
}
