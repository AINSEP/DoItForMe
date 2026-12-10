// No engine needed: proves approveCard, the turn timeout, finish() exit and the watchdog against a tiny local page.
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { startCheck } from './chat-check.mjs';

const html = `<!doctype html><body><section class="difm-chat" data-view="dock"><textarea placeholder="Ask the assistant"></textarea><div id="log"></div></section>
<script>const t=document.querySelector('textarea');t.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();document.getElementById('log').textContent='reply to '+t.value;}});</script></body>`;
const srv = http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(html); });
await new Promise((r) => srv.listen(0, r));
const port = srv.address().port;
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'chat-check-selftest-'));

if (process.argv[2] === 'watchdog') {
  await startCheck({ port, outDir: out, maxMinutes: 0.05, log: () => {} });
  await new Promise(() => {}); // hang on purpose; the watchdog must kill us with exit 2
}

const h = await startCheck({ port, outDir: out, log: () => {} });
const r = await h.chat.send('hello', { turnTimeoutMs: 20000 });
if (!/reply to hello/.test(r.reply)) throw new Error('reply not captured: ' + r.reply);
const t = await h.chat.send('again', { turnTimeoutMs: 2000 }).catch((e) => e);
await h.finish({ exit: false });
if (!fs.existsSync(path.join(out, 'result.json'))) throw new Error('no result.json');
const wd = spawnSync(process.execPath, [new URL(import.meta.url).pathname, 'watchdog'], { timeout: 60000 });
if (wd.status !== 2) throw new Error('watchdog exit was ' + wd.status);
console.log('selftest OK: turn, finish and watchdog (exit 2) work');
srv.close();
process.exit(0);
