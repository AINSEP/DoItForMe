import assert from 'node:assert/strict';
import { it } from 'node:test';
import { strFromU8, unzipSync } from 'fflate';
import { docFont } from '@difm/contracts';
import { exportDocument } from '@difm/views-design/adapters';

const load = async () => undefined;
// A browser writes a name with a space in quotes, which `innerHTML` then escapes. Older documents hold bare names.
const stored = (font: string) => [`font-family: &quot;${font}&quot;;`, `font-family: ${font};`, `font-family: '${font}';`]
  .map((style) => `<p><span style="${style} font-size: 14pt">Words</span></p>`);

it('writes every font a document offers into Word by its own name', async () => {
  for (const font of docFont.options) {
    for (const html of stored(font)) {
      const bytes = Buffer.from((await exportDocument(html, 'Fonts', 'docx', load)).bytes);
      const xml = strFromU8(unzipSync(bytes)['word/document.xml']!);
      const named = [...xml.matchAll(/<w:rFonts [^>]*w:ascii="([^"]*)"/gu)].map((match) => match[1]);
      assert.deepEqual(named, [font], html);
    }
  }
});

it('exports every font a document offers to PDF, in the matching typeface', async () => {
  const faces = { Arial: /Roboto/u, Georgia: /^Times-Roman$/u, Verdana: /Roboto/u, 'Courier New': /^Courier$/u, 'Times New Roman': /^Times-Roman$/u };
  for (const font of docFont.options) {
    for (const html of stored(font)) {
      const pdf = Buffer.from((await exportDocument(html, 'Fonts', 'pdf', load)).bytes).toString('latin1');
      const used = [...pdf.matchAll(/\/BaseFont \/([\w+-]+)/gu)].map((match) => match[1]!);
      assert.ok(used.length > 0, html);
      for (const face of used) assert.match(face, faces[font], html);
    }
  }
});
