import { bridge, confirmAppDialog, goto } from './drive.mjs';
import { buildFile } from './fixture-files.mjs';
import { findSeededItem } from './preflight.mjs';

const maxDropFiles = 20;

async function dropBatch({ page, files }) {
  let done = false;
  const pending = page.evaluate(async ({ files }) => {
    const list = files.map((f) => new File([Uint8Array.from(atob(f.b64), (ch) => ch.charCodeAt(0))], f.name, { type: f.type }));
    return window.difm.library.drop({ files: list });
  }, { files }).finally(() => { done = true; });
  const confirm = async () => {
    while (!done) {
      await new Promise((resolve) => setTimeout(resolve, 400));
      if (!done) await confirmAppDialog({ page });
    }
  };
  const [result] = await Promise.all([pending, confirm()]);
  return result ?? {};
}

/** Drops seed files into the Library like a user would; `office: true` also opens a .docx/.csv as a Doc or Sheet. */
export async function dropFiles({ page, step, fixturesDir, cloud, materializeDocs, onSeeded }) {
  const files = step.drop.map((spec) => buildFile({ spec, fixturesDir }));
  // Remember same-name items that existed before the drop, so an older file cannot verify a missing seed.
  const before = new Set();
  for (const stem of new Set(files.map((f) => f.name.replace(/\.[^.]+$/, '')))) {
    const existing = await bridge({ page, call: 'library.request', input: { type: 'list', filter: { query: stem, limit: 50 } } });
    for (const item of existing?.items ?? []) before.add(item.id);
  }
  // The bridge takes up to 20 local files per drop, so larger seeds go in batches like a user would drop them.
  const result = { ids: [], failed: [] };
  for (let start = 0; start < files.length; start += maxDropFiles) {
    const batch = await dropBatch({ page, files: files.slice(start, start + maxDropFiles) });
    result.failed.push(...(batch.failed ?? []));
    const ids = batch.ids ?? [];
    for (let index = 0; index < Math.min(maxDropFiles, files.length - start); index += 1) result.ids.push(ids[index]);
  }
  if (result.failed?.length) throw new Error(`Seed import failed: ${result.failed.map((f) => `${f.name}: ${f.message}`).join('; ')}`);
  const found = [];
  for (const [index, f] of files.entries()) {
    const stem = f.name.replace(/\.[^.]+$/, '');
    const pageOf = await bridge({ page, call: 'library.request', input: { type: 'list', filter: { query: stem, limit: 20 } } });
    const id = result.ids?.[index];
    const item = findSeededItem({ items: pageOf.items, name: f.name, id, before });
    if (!item) throw new Error(`Seed file ${f.name} did not show up in the Library.`);
    onSeeded?.(item);
    const spec = step.drop.find((d) => d.name === f.name);
    if (spec.tags) await bridge({ page, call: 'library.request', input: { type: 'tags', id: item.id, tags: spec.tags } });
    const entry = step.office ? await bridge({ page, call: 'views.request', input: { type: 'office', command: { type: 'library', id: item.id } } }) : { ...item, key: `library:${item.id}` };
    if (cloud && step.office && spec.paragraphs?.length) {
      // Open the imported DOCX so its lazy editor revision exists before the unchanged snapshot.
      await goto({ page, route: 'office-docs?id=' + entry.id });
      await page.locator('.tiptap').filter({ hasText: spec.paragraphs[0] }).waitFor({ state: 'visible', timeout: 15_000 });
    } else if (materializeDocs && step.office && spec.paragraphs?.length) {
      // Catalog admission alone leaves the editor row missing from the docs baseline.
      const snapshot = await bridge({ page, call: 'views.request', input: { type: 'editorOpen', id: entry.id } });
      if (snapshot.kind !== 'Document' || !snapshot.html.includes(spec.paragraphs[0])) {
        throw new Error(`Seed document ${f.name} did not open with the expected content.`);
      }
    }
    found.push(entry);
  }
  return found.length === 1 ? found[0] : found;
}
