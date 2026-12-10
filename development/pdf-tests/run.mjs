#!/usr/bin/env node
// Automated PDF fill-and-sign test runner (browser mode). See README.md.
// Drives the real app with Playwright's bundled Chromium, approves approval cards by itself,
// renders the signed output and checks mark geometry. Never commit inputs or outputs.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const { chromium } = await import(path.join(repo, 'node_modules/playwright-core/index.mjs'));
const pdfjsDir = path.join(repo, 'apps/desktop/node_modules/pdfjs-dist');

// ---------- args ----------
const args = Object.fromEntries(process.argv.slice(2).reduce((a, x, i, all) => {
  if (x.startsWith('--')) a.push([x.slice(2), all[i + 1] && !all[i + 1].startsWith('--') ? all[i + 1] : 'true']);
  return a;
}, []));
const need = (k) => { if (!args[k]) { console.error(`missing --${k}\nusage: node run.mjs --pdf <file> --out <dir> [--persona "Name|Street|City, ST ZIP|TIN"] [--base http://localhost:5194] [--data-dir <app data dir>] [--prompt "..."] [--panel main|side] [--headless] [--timeout 300]`); process.exit(2); } return args[k]; };
const pdfPath = path.resolve(need('pdf'));
const outDir = path.resolve(need('out'));
const base = args.base || 'http://localhost:5194';
const dataDir = args['data-dir'] || process.env.DIFM_USER_DATA_DIR || '';
const [pName, pStreet, pCity, pTin] = (args.persona || 'Sam Rivera|100 Example St|Springfield, IL 62701|000-00-0000').split('|');
const maxSecs = Number(args.timeout || 300);
const panel = args.panel || 'side';
if (/Application Support\/Do It For Me/.test(dataDir) || /:5176\b/.test(base)) { console.error('refusing: owner data dir or port 5176'); process.exit(2); }
fs.mkdirSync(outDir, { recursive: true });
const runId = crypto.randomBytes(3).toString('hex');
const stem = path.basename(pdfPath, '.pdf');
const tag = `${stem}-${runId}`;
const uniqueName = `${tag}.pdf`;
const copyPath = path.join(outDir, uniqueName);
fs.copyFileSync(pdfPath, copyPath); // fresh document every run
const prompt = args.prompt || `Fill this out for ${pName} (${pStreet}, ${pCity}, TIN ${pTin}, a fictional test persona) and sign it, date today. Use one approval.`;
const log = [];
const say = (m) => { const l = `[${((Date.now() - T0) / 1000).toFixed(1)}s] ${m}`; log.push(l); console.log(l); };
const T0 = Date.now();

// ---------- browser ----------
function findChromium() {
  const root = path.join(os.homedir(), 'Library/Caches/ms-playwright');
  try {
    const dirs = fs.readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort().reverse();
    for (const d of dirs) {
      for (const sub of ['chrome-mac-x64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing', 'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing', 'chrome-mac/Chromium.app/Contents/MacOS/Chromium']) {
        const p = path.join(root, d, sub); if (fs.existsSync(p)) return p;
      }
    }
  } catch {}
  return undefined;
}
const result = { pdf: stem, runId, status: 'UNKNOWN', approvals: [], expiredBeforeClick: [], problems: [], marks: [], pages: [] };
const browser = await chromium.launch({ headless: !!args.headless, executablePath: findChromium() });
const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
const page = await ctx.newPage();
const finish = async (code) => {
  fs.writeFileSync(path.join(outDir, `${tag}-result.json`), JSON.stringify(result, null, 2));
  fs.writeFileSync(path.join(outDir, `${tag}-run.log`), log.join('\n'));
  await browser.close().catch(() => {});
  console.log(`RESULT ${tag}: ${result.status}${result.problems.length ? ' | ' + result.problems.length + ' problem(s)' : ''}`);
  process.exit(code);
};
const shot = (n) => page.screenshot({ path: path.join(outDir, `${tag}-${n}.png`) }).catch(() => {});

try {
  // ---------- import and open ----------
  await page.goto(base + '/');
  await page.waitForTimeout(3000);
  await page.getByText('Set up later').click({ timeout: 2500 }).catch(() => {});
  await page.getByText('PDFs', { exact: true }).first().click();
  await page.waitForTimeout(1500);
  await page.locator('input[type=file]').first().setInputFiles(copyPath);
  await page.locator('main').getByText(uniqueName, { exact: true }).first().waitFor({ timeout: 30000 });
  say(`imported ${uniqueName}`);
  await page.locator('main').getByText(uniqueName, { exact: true }).locator('visible=true').first().click();
  await page.waitForTimeout(2500);
  const box = () => page.getByPlaceholder(/Ask the assistant/).locator('visible=true').last();
  if (!(await box().count())) { await page.keyboard.press('ControlOrMeta+k'); await page.waitForTimeout(1200); }
  if (panel === 'main') {
    await page.getByText('Chat', { exact: true }).first().click().catch(() => {});
    await page.waitForTimeout(1500);
  }
  await shot('01-before');

  // ---------- chat with auto-approval ----------
  const startedAt = Date.now() - 1000;
  await box().fill(prompt);
  await box().press('Enter');
  say('prompt sent');
  const cardSeen = new Map(); // card key -> first seen ms
  const approveRe = /^\s*(Confirm|Approve|Allow( once)?)\s*$/i;
  let idleSince = 0;
  const deadline = Date.now() + maxSecs * 1000;
  while (Date.now() < deadline) {
    await page.waitForTimeout(250);
    if (args.debug && Date.now() - (globalThis.__dbg || 0) > 1500) {
      globalThis.__dbg = Date.now();
      const info = [];
      for (const f of page.frames()) { let b = []; try { b = await f.locator('button').evaluateAll((e) => e.map((x) => (x.innerText || x.getAttribute('aria-label') || '').trim().slice(0, 25)).filter(Boolean)); } catch {} info.push(`${f === page.mainFrame() ? 'MAIN' : f.url().slice(0, 50)} :: ${b.slice(-8).join(' | ')}`); }
      say('DEBUG frames: ' + info.join(' || '));
    }
    for (const f of page.frames()) {
      // Approval cards are MCP-UI iframes (/__difm/mcp-ui-sandbox); their primary button is named by the action ("Save signed copy", ...).
      const inCard = /mcp-ui-sandbox/.test(f.url());
      const btn = inCard
        ? f.locator('button:visible').filter({ hasNotText: /cancel|deny|decline|reject|not now|no thanks/i })
        : f.locator('button:visible').filter({ hasText: approveRe });
      let n = 0; try { n = await btn.count(); } catch { continue; }
      if (n) {
        const key = `${f.url()}#${result.approvals.length}`;
        if (!cardSeen.has(key)) cardSeen.set(key, Date.now());
        const waited = ((Date.now() - cardSeen.get(key)) / 1000).toFixed(1);
        await shot(`02-card-${result.approvals.length + 1}`);
        await btn.first().click({ timeout: 3000 }).then(() => {
          result.approvals.push({ n: result.approvals.length + 1, waitedBeforeClickSec: Number(waited), frame: f === page.mainFrame() ? 'main' : 'iframe' });
          say(`approval ${result.approvals.length} confirmed (${f === page.mainFrame() ? 'main page' : 'iframe'}), card up ${waited}s`);
        }).catch((e) => say('click failed ' + e.message.slice(0, 60)));
        cardSeen.delete(key);
        await page.waitForTimeout(1000);
      }
    }
    const stop = await page.getByRole('button', { name: 'Stop run' }).count();
    if (stop) idleSince = 0; else if (!idleSince) idleSince = Date.now();
    if (idleSince && Date.now() - idleSince > 4000 && Date.now() - startedAt > 8000) break;
  }
  await page.waitForTimeout(1500);
  const bodyText = await page.locator('body').innerText();
  fs.writeFileSync(path.join(outDir, `${tag}-chat.txt`), bodyText);
  await shot('03-after');
  const expired = /approval is no longer available/i.test(bodyText) || /declined or expired/i.test(bodyText);
  if (expired && !result.approvals.length) {
    result.status = 'BLOCKED-HARNESS';
    result.problems.push('Approval card expired or declined before the runner could click it (no card button found).');
    await finish(3);
  }
  if (expired) result.expiredBeforeClick.push('a card showed expired/declined text even though ' + result.approvals.length + ' approval(s) were clicked');

  // ---------- find signed output ----------
  let signedPath = '';
  // The app opens the signed copy in the viewer; use its Download button (a real browser download).
  const viewerTitle = await page.locator('main').innerText().catch(() => '');
  if (bodyText.includes(`${tag}-signed.pdf`) || /Signed copy/.test(viewerTitle)) {
    const dl = page.getByRole('button', { name: /^Download (file|signed copy)$/ }).locator('visible=true').first();
    try {
      const [d] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), dl.click({ timeout: 5000 })]);
      signedPath = path.join(outDir, `${tag}-signed.pdf`);
      await d.saveAs(signedPath);
    } catch (e) { say('download from viewer failed: ' + e.message.split('\n')[0]); signedPath = ''; }
  }
  if (!signedPath) {
    result.status = result.approvals.length ? 'FAIL-APP' : 'FAIL-NO-APPROVAL';
    result.problems.push(result.approvals.length ? 'Approved, but no signed copy opened in the viewer.' : 'No approval card appeared and no signed copy was made (the assistant may have declined; see chat.txt).');
    await finish(1);
  }
  say('signed copy saved ' + path.basename(signedPath));

  // ---------- render + geometry in a page served locally ----------
  const srv = http.createServer((req, res) => {
    const u = decodeURIComponent(req.url.split('?')[0]);
    const send = (p, t) => { try { res.writeHead(200, { 'content-type': t }); res.end(fs.readFileSync(p)); } catch { res.writeHead(404); res.end(); } };
    if (u === '/') return send(path.join(here, 'render.html'), 'text/html');
    if (u === '/orig.pdf') return send(pdfPath, 'application/pdf');
    if (u === '/signed.pdf') return send(signedPath, 'application/pdf');
    if (u.startsWith('/pdfjs/')) return send(path.join(pdfjsDir, 'build', u.slice(7)), u.endsWith('.mjs') ? 'text/javascript' : 'application/octet-stream');
    res.writeHead(404); res.end();
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const rp = await ctx.newPage();
  await rp.goto(`http://127.0.0.1:${srv.address().port}/`);
  await rp.waitForFunction('window.__ready === true', null, { timeout: 30000 });
  const analysis = await rp.evaluate(() => window.analyze());
  srv.close();
  result.pages = analysis.pages.map((p) => ({ page: p.page, marks: p.marks.length }));
  for (const p of analysis.pages) {
    fs.writeFileSync(path.join(outDir, `${tag}-signed-p${p.page}.png`), Buffer.from(p.png.split(',')[1], 'base64'));
    for (const m of p.marks) {
      result.marks.push({ page: p.page, text: m.text, gapPt: m.gapPt, overlaps: m.overlaps, notes: m.notes });
      for (const nt of m.notes || []) result.problems.push(`page ${p.page}: mark "${m.text || '[graphic]'}" ${nt}`);
      for (const o of m.overlaps) result.problems.push(`page ${p.page}: mark "${m.text || '[graphic]'}" overlaps printed text "${o}"`);
      if (m.gapPt !== null && (m.gapPt < -1.5 || m.gapPt > 4.5)) result.problems.push(`page ${p.page}: mark "${m.text || '[graphic]'}" sits ${m.gapPt} pt from its line (expected 0 to 4)`);
    }
  }
  result.signedPageCount = analysis.signedPages;
  result.originalPageCount = analysis.origPages;
  if (analysis.signedPages !== analysis.origPages) result.problems.push(`page count changed ${analysis.origPages} -> ${analysis.signedPages} (certificate page?)`);
  if (!result.marks.some((m) => m.text || true) || result.marks.length === 0) result.problems.push('no marks were placed on the document');
  result.status = result.problems.length ? 'FAIL-GEOMETRY' : 'PASS';
  await finish(result.problems.length ? 1 : 0);
} catch (e) {
  result.status = 'ERROR';
  result.problems.push(String(e.message || e).split('\n')[0]);
  await shot('99-error');
  await finish(4);
}
