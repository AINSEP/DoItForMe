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

const stemOf = ({ name }) => name.replace(/\.[^.]+$/, '');

async function libraryItems(page, query, limit) {
  const result = await bridge({ page, call: 'library.request', input: { type: 'list', filter: { query, limit } } });
  return result?.items ?? [];
}

async function previousItemIds(page, files) {
  // Remember same-name items that existed before the drop, so an older file cannot verify a missing seed.
  const before = new Set();
  for (const stem of new Set(files.map(stemOf))) {
    for (const item of await libraryItems(page, stem, 50)) before.add(item.id);
  }
  return before;
}

async function importBatches(page, files) {
  // The bridge takes up to 20 local files per drop, so larger seeds go in batches like a user would drop them.
  const result = { ids: [], failed: [] };
  for (let start = 0; start < files.length; start += maxDropFiles) {
    const batch = await dropBatch({ page, files: files.slice(start, start + maxDropFiles) });
    result.failed.push(...(batch.failed ?? []));
    const ids = batch.ids ?? [];
    for (let index = 0; index < Math.min(maxDropFiles, files.length - start); index += 1) result.ids.push(ids[index]);
  }
  if (result.failed.length) {
    throw Object.assign(new Error('One or more Library seed imports failed.'), { code: 'EVAL_SEED_IMPORT_FAILED' });
  }
  return result.ids;
}

async function prepareSeed({ page, item, spec, office, cloud, materializeDocs }) {
  if (spec.tags) await bridge({ page, call: 'library.request', input: { type: 'tags', id: item.id, tags: spec.tags } });
  if (!office) return { ...item, key: `library:${item.id}` };
  const entry = await bridge({ page, call: 'views.request', input: { type: 'office', command: { type: 'library', id: item.id } } });
  const paragraph = spec.paragraphs?.[0];
  if (!spec.paragraphs?.length) return entry;
  if (cloud) {
    // Open the imported DOCX so its lazy editor revision exists before the unchanged snapshot.
    await goto({ page, route: 'office-docs?id=' + entry.id });
    await page.locator('.tiptap').filter({ hasText: paragraph }).waitFor({ state: 'visible', timeout: 15_000 });
  } else if (materializeDocs) {
    // Catalog admission alone leaves the editor row missing from the docs baseline.
    const snapshot = await bridge({ page, call: 'views.request', input: { type: 'editorOpen', id: entry.id } });
    if (snapshot.kind !== 'Document' || !snapshot.html.includes(paragraph)) {
      throw Object.assign(new Error('The seeded document did not open with the expected content.'), {
        code: 'EVAL_SEED_DOCUMENT_CONTENT',
      });
    }
  }
  return entry;
}

/** Drops seed files into the Library like a user would; `office: true` also opens a .docx/.csv as a Doc or Sheet. */
export async function dropFiles({ page, step, fixturesDir, cloud, materializeDocs, onSeeded }) {
  const files = step.drop.map((spec) => buildFile({ spec, fixturesDir }));
  const consumed = await previousItemIds(page, files);
  const ids = await importBatches(page, files);
  const reserved = new Set(ids.filter(Boolean));
  const found = [];
  for (const [index, file] of files.entries()) {
    const id = ids[index];
    const items = await libraryItems(page, stemOf(file), 50);
    const before = id ? consumed : new Set([...consumed, ...reserved]);
    const item = findSeededItem({ items, name: file.name, id, before });
    if (!item) {
      throw Object.assign(new Error(`The Library has no distinct item for seed file ${index + 1}.`), {
        code: 'EVAL_SEED_FILE_MISSING',
      });
    }
    consumed.add(item.id);
    onSeeded?.(item);
    found.push(await prepareSeed({ page, item, spec: step.drop[index], office: step.office, cloud, materializeDocs }));
  }
  return found.length === 1 ? found[0] : found;
}
