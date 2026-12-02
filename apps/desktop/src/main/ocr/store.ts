import type { DatabaseSync } from 'node:sqlite';
import type { ExtractReview, OcrPage, ScanEngine } from '../../contracts/ocr.ts';
import { sqliteTransaction } from '../sqlite-client.ts';

export function createOcrStore({ db }: { db: DatabaseSync }) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS library_ocr_sources (
      item_id TEXT PRIMARY KEY REFERENCES library_items(id) ON DELETE CASCADE,
      page_count INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS library_ocr_pages (
      item_id TEXT NOT NULL REFERENCES library_ocr_sources(item_id) ON DELETE CASCADE,
      page INTEGER NOT NULL,
      engine TEXT NOT NULL,
      content TEXT NOT NULL CHECK (json_valid(content)),
      PRIMARY KEY (item_id, page)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS library_extract_reviews (
      item_id TEXT PRIMARY KEY REFERENCES library_items(id) ON DELETE CASCADE,
      content TEXT NOT NULL CHECK (json_valid(content))
    ) STRICT;
  `);
  const putSource = db.prepare('INSERT INTO library_ocr_sources VALUES (?, ?) ON CONFLICT(item_id) DO UPDATE SET page_count = excluded.page_count');
  const putPage = db.prepare(`INSERT INTO library_ocr_pages VALUES (?, ?, ?, ?)
    ON CONFLICT(item_id, page) DO UPDATE SET engine = excluded.engine, content = excluded.content`);
  const count = db.prepare('SELECT page_count FROM library_ocr_sources WHERE item_id = ?');
  const list = db.prepare('SELECT page, engine FROM library_ocr_pages WHERE item_id = ? ORDER BY page');
  const get = db.prepare('SELECT content FROM library_ocr_pages WHERE item_id = ? AND page = ?');
  const lookup = db.prepare('SELECT content FROM library_extract_reviews WHERE item_id = ?');
  const putReview = db.prepare('INSERT INTO library_extract_reviews VALUES (?, ?) ON CONFLICT(item_id) DO UPDATE SET content = excluded.content');
  return {
    savePages: ({ id, pageCount, pages }: { id: string; pageCount: number; pages: OcrPage[] }) => sqliteTransaction({ db, work: () => {
      putSource.run(id, pageCount);
      for (const page of pages) putPage.run(id, page.page, page.engine, JSON.stringify(page));
    } }),
    count: ({ id }: { id: string }) => (count.get(id)?.page_count as number | undefined) ?? null,
    list: ({ id }: { id: string }) => list.all(id) as { page: number; engine: ScanEngine }[],
    page: ({ id, page }: { id: string; page: number }) => {
      const row = get.get(id, page);
      return row ? JSON.parse(String(row.content)) as OcrPage : null;
    },
    review: ({ id }: { id: string }) => {
      const row = lookup.get(id);
      return row ? JSON.parse(String(row.content)) as ExtractReview : null;
    },
    saveReview: ({ id, review }: { id: string; review: ExtractReview }) => { putReview.run(id, JSON.stringify(review)); },
  };
}

export type OcrStore = ReturnType<typeof createOcrStore>;
