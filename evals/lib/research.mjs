import { JSDOM } from 'jsdom';
import { query } from './db.mjs';

// Read persisted content independently of the live editor. A full-page screenshot
// still clips the scrollable Word canvas and cannot establish link destinations.
export function savedResearch({ dataDir, since, research }) {
  const rows = query({ dataDir, sql: `SELECT json_extract(e.content, '$.html') AS html
    FROM office_items o JOIN embedded_editors e ON e.key = o.resource
    WHERE o.title = ? AND o.kind = 'Document' AND o.trashed = 0 AND o.updated >= ? AND e.pending = 0`,
    params: [research.title, since] });
  if (rows.length !== 1) throw new Error('Expected one saved research document without pending changes.');
  const doc = JSDOM.fragment(rows[0].html);
  const headings = [...doc.querySelectorAll('h1,h2,h3,h4,h5,h6')].filter(h => /^Sources$/iu.test(h.textContent.trim()));
  if (headings.length !== 1) throw new Error('Expected one Sources heading.');
  const after = node => Boolean(headings[0].compareDocumentPosition(node) & 4);
  const citations = [];
  const sources = [];
  for (const link of doc.querySelectorAll('a')) {
    const url = link.getAttribute('href');
    if (!link.textContent.trim() || !research.claims.some(claim => claim.url === url)) {
      throw new Error('Empty or unexpected research link.');
    }
    if (after(link)) sources.push(url);
    else citations.push({ url, text: link.closest('p,li,td')?.textContent ?? '' });
  }
  for (const { claim, url } of research.claims) {
    if (!citations.some(c => c.url === url && c.text.includes(claim))) throw new Error('Missing linked evidence for ' + claim);
    if (sources.filter(source => source === url).length !== 1) throw new Error('Expected one Sources entry for ' + claim);
  }
  const warning = new RegExp(research.warning, 'iu');
  if (![...doc.querySelectorAll('p,li,td')].some(block => !after(block) &&
    block.textContent.includes(research.unsupported) && warning.test(block.textContent))) {
    throw new Error('Missing weak-evidence warning for ' + research.unsupported);
  }
  for (const link of doc.querySelectorAll('a')) link.append(' (' + link.getAttribute('href') + ')');
  // Leave room for the rubric and reply in a single CLI argument, even for
  // multi-byte text. Keep the end where the evidence and Sources often live.
  const text = [...doc.children].map(block => block.textContent).join('\n');
  return text.length <= 24000 ? text : text.slice(0, 12000) + '\n[… middle omitted …]\n' + text.slice(-12000);
}
