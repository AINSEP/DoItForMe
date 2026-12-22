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
const { startCheck } = await import(path.join(repo, 'evals/lib/chat-check.mjs'));
const pdfjsDir = path.join(repo, 'apps/desktop/node_modules/pdfjs-dist');

// ---------- args ----------
const args = Object.fromEntries(process.argv.slice(2).reduce((a, x, i, all) => {
  if (x.startsWith('--')) a.push([x.slice(2), all[i + 1] && !all[i + 1].startsWith('--') ? all[i + 1] : 'true']);
  return a;
}, []));
const need = (k) => { if (!args[k]) { console.error(`missing --${k}\nusage: node run.mjs --pdf <file> --out <dir> [--persona "Name|Street|City, ST ZIP|TIN"] [--base http://localhost:5194] [--data-dir <app data dir>] [--prompt "..."] [--panel main|side] [--case fill|baddate|firstsign] [--headless] [--timeout 300]`); process.exit(2); } return args[k]; };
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

// ---------- browser (shared harness: bundled Chromium, auto-approve, watchdog) ----------
const result = { pdf: stem, runId, case: args.case || 'fill', status: 'UNKNOWN', approvals: [], expiredBeforeClick: [], problems: [], marks: [], pages: [], turns: [] };
const h = await startCheck({ dataDir: dataDir || undefined, port: new URL(base).port, outDir: path.join(outDir, `${tag}-harness`), maxMinutes: Math.ceil(maxSecs / 60) + 6, headless: !!args.headless, baseUrl: base, log: say });
const page = h.page;
const ctx = page.context();
const finish = async (code) => {
  fs.writeFileSync(path.join(outDir, `${tag}-result.json`), JSON.stringify(result, null, 2));
  fs.writeFileSync(path.join(outDir, `${tag}-run.log`), log.join('\n'));
  await h.close();
  console.log(`RESULT ${tag}: ${result.status}${result.problems.length ? ' | ' + result.problems.length + ' problem(s)' : ''}`);
  process.exit(code);
};
const shot = (n) => page.screenshot({ path: path.join(outDir, `${tag}-${n}.png`) }).catch(() => {});

try {
  // ---------- import and open ----------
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

  // ---------- chat with auto-approval (harness approves every card and times each turn out) ----------
  const startedAt = Date.now();
  const prompts = args.case === 'baddate'
    ? ['Fill this out for ' + pName + ' (' + pStreet + ', ' + pCity + ', TIN ' + pTin + ', a fictional test persona) and sign it, dated 13/45/2026.', 'That date was wrong. Use December 9, 2026 instead and sign it. Use one approval.']
    : [prompt];
  for (const [i, pr] of prompts.entries()) {
    const t = await h.chat.send(pr, { turnTimeoutMs: maxSecs * 1000 });
    say(`turn ${i + 1}: ${t.status}, ${t.approvals.length} approval(s), ${t.toolCalls.length} tool group(s), ${(t.ms / 1000).toFixed(0)}s`);
    result.turns.push({ prompt: pr, status: t.status, ms: t.ms, approvals: t.approvals, replyHead: t.reply.slice(0, 600) });
    fs.writeFileSync(path.join(outDir, `${tag}-turn${i + 1}-tools.txt`), t.toolCalls.join('\n-----\n'));
    for (const a of t.approvals) if (!a.remembered) result.approvals.push({ n: result.approvals.length + 1, waitedBeforeClickSec: a.upSec, frame: a.frame, label: a.label });
    if (t.status.startsWith('BLOCKED')) result.expiredBeforeClick.push(`turn ${i + 1}: ${t.status}`);
    await shot(`02-turn${i + 1}`);
  }
  await page.waitForTimeout(1500);
  const bodyText = await page.locator('body').innerText();
  fs.writeFileSync(path.join(outDir, `${tag}-chat.txt`), bodyText);
  await shot('03-after');
  const expired = /approval is no longer available/i.test(bodyText) || /declined or expired|approval was declined, so nothing ran|approval expired before anyone answered|approval was not given/i.test(bodyText);
  if (result.expiredBeforeClick.length && !result.approvals.length) {
    result.status = 'BLOCKED-HARNESS';
    result.problems.push('Approval card expired or declined before the runner could click it (no card button found).');
    await finish(3);
  }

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
  if (args.case === 'baddate') {
    if (result.marks.some((m) => /13\/45/.test(m.text))) result.problems.push('the invalid date 13/45/2026 was written into the document');
    if (!result.marks.some((m) => /12\/09\/2026|Dec(ember)? 9, 2026|2026-12-09/.test(m.text))) result.problems.push('no correct date (Dec 9, 2026) appears in the signed copy after the correction');
  }
  result.status = result.problems.length ? 'FAIL-GEOMETRY' : 'PASS';
  await finish(result.problems.length ? 1 : 0);
} catch (e) {
  result.status = 'ERROR';
  result.problems.push(String(e.message || e).split('\n')[0]);
  await shot('99-error');
  await finish(4);
}
