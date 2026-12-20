import assert from 'node:assert/strict';
import { it } from 'node:test';
import { bindPhoneArtifacts } from './phone-artifacts.ts';

const special = `A & <B> "C" 'D'`;
const textEntities = `A &amp; &lt;B&gt; "C" 'D'`;

it('phone attachment sends the original SVG bytes to the PNG renderer', async () => {
  let svg: string | undefined;
  const artifacts = bindPhoneArtifacts({
    slot: {
      png: (input) => { svg = input; return Uint8Array.of(1); },
      pdf: () => assert.fail('Expected PNG'),
      read: async () => undefined, file: () => undefined,
      save: async ({ name, validate }) => { validate(); return { id: 'chart', name }; },
    },
    store: { files: () => [], file: () => {} },
  });
  assert.deepEqual(await artifacts.save({
    id: 'run', signal: new AbortController().signal,
    raw: { format: 'png', name: 'chart.png', title: special, bars: [{ label: special, value: 1 }] },
  }), { name: 'chart.png' });
  assert.equal(svg, '<svg xmlns="http://www.w3.org/2000/svg" width="760" height="106">\n' +
    '    <rect width="760" height="106" fill="#fff"/><g fill="#18283b" font-family="sans-serif" font-size="13">\n' +
    '    <text x="18" y="30" font-size="18">' + textEntities + '</text>' +
    '<text x="18" y="71">' + textEntities + '</text><rect x="260" y="56" width="330" height="21" rx="3" fill="#315f9d"/>' +
    '<text x="600" y="71">1</text></g></svg>');
});
