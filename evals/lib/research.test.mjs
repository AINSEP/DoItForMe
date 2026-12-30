import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { act, createElement, createRef } from 'react';
import { createRoot } from 'react-dom/client';
import scenario from '../scenarios/research-doc.json' with { type: 'json' };
import { judgePrompt } from './judge.mjs';

test('reopened research retains repeated links, evidence warning and last-page Sources', async t => {
  const dom = new JSDOM('<main></main>', { pretendToBeVisual: true });
  t.after(() => dom.window.close());
  for (const key of ['window', 'document', 'Node', 'HTMLElement', 'MutationObserver', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame']) {
    globalThis[key] = dom.window[key];
    t.after(() => Reflect.deleteProperty(globalThis, key));
  }
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  t.after(() => Reflect.deleteProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT'));
  const { WordProcessor } = await import('@jini-ai/office/docs/tiptap');
  async function reopen(html) {
    const root = createRoot(document.querySelector('main'));
    const handle = createRef();
    await act(async () => root.render(createElement(WordProcessor, {
      html, handle, readOnly: true, label: 'Research', Glyph: () => null, onChange() {}, onSelection() {},
    })));
    const saved = handle.current.read().html;
    await act(async () => root.unmount());
    // Tiptap defers editor destruction until the next task.
    await new Promise(resolve => setTimeout(resolve, 10));
    return saved;
  }
  const check = structuredClone(scenario.cases[0].checks.find(c => c.type === 'judge'));
  const urls = ['https://example.org/early', 'https://example.org/final'];
  const [early, final] = urls.map((url, i) => {
    check.research.claims[i].url = url;
    return `<a href="${url}">Revision ${i + 1}</a>`;
  });
  const body = `<p>2015 ${early}</p><p>Initial plan ${early}</p><p>2020 ${final}</p>` +
    '<p>Background details.</p>'.repeat(1400) + '<p>Support through 2030 is unsupported.</p>';
  const html = await reopen(body + `<h2>Sources</h2><p>${early}</p><p>${final}</p>`);
  const dataDir = mkdtempSync(join(tmpdir(), 'research-'));
  t.after(() => rmSync(dataDir, { recursive: true }));
  const db = new DatabaseSync(join(dataDir, 'app.db'));
  db.exec(`CREATE TABLE office_items(title,kind,trashed,updated,resource);
    CREATE TABLE embedded_editors(key,content,pending)`);
  db.prepare("INSERT INTO office_items VALUES (?,'Document',0,1,1)").run(check.research.title);
  db.prepare('INSERT INTO embedded_editors VALUES (1,?,0)').run(JSON.stringify({ html }));
  db.close();
  const prompt = () => judgePrompt({ check, reply: '', dataDir, since: 1 });
  const captured = prompt();
  assert.match(captured, /middle omitted/u);
  assert.ok(captured.indexOf('Sources\n') > 6000);
  assert.ok(captured.includes('Sources\nRevision 1 (' + urls[0] + ')\nRevision 2 (' + urls[1] + ')'));
  const reader = new DatabaseSync(join(dataDir, 'app.db'));
  t.after(() => reader.close());
  const persisted = JSON.parse(reader.prepare('SELECT content FROM embedded_editors').get().content).html;
  const reopened = JSDOM.fragment(await reopen(persisted));
  assert.deepEqual([...reopened.querySelectorAll('a')].map(a => a.href), [urls[0], ...urls, ...urls]);
  function reject(content, reason) {
    reader.prepare('UPDATE embedded_editors SET content=?').run(JSON.stringify({ html: content }));
    assert.throws(prompt, reason);
  }
  reject(html.slice(0, html.lastIndexOf('<p>')), /Sources entry for 2020/u);
  reject(html + '<p>' + early + '</p>', /Sources entry for 2015/u);
  reject(html.replace(/<a .*?<\/a>/u, 'Revision 1'), /linked evidence for 2015/u);
  reject(html.replace('unsupported', 'confirmed'), /weak-evidence warning/u);
});
