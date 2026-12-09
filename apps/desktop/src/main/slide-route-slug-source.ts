import type { DatabaseSync } from 'node:sqlite';

/** Capture presenter slide titles and membership in the same write as the deck draft. */
export function captureSlideRouteSlugs(db: DatabaseSync) {
  if (db.prepare("SELECT family FROM route_slug_sources WHERE family = 'slide'").get()) return;
  if (!db.prepare("SELECT name FROM sqlite_schema WHERE name = 'office_slide_decks'").get()) return;
  const queue = 'INSERT INTO route_slug_changes (family,id,title,deleted)';
  const slides = (draft: string) => `json_each(${draft}, '$.slides') AS slide`;
  const address = "json_extract(slide.value, '$.id')";
  const title = "json_extract(slide.value, '$.content.title')";
  const additions = `${queue} SELECT 'slide:' || new.id, ${address}, ${title}, 0 FROM ${slides('new.draft')};`;
  const remove = (condition = '1') =>
    `${queue} SELECT 'slide:' || old.id, ${address}, NULL, 1 FROM ${slides('old.draft')} WHERE ${condition};`;
  db.exec(`
    ${queue} SELECT 'slide:' || deck.id, ${address}, ${title}, 0
      FROM office_slide_decks AS deck, ${slides('deck.draft')} ORDER BY deck.id, slide.key;
    CREATE TRIGGER route_slug_slide_insert AFTER INSERT ON office_slide_decks BEGIN
      ${additions}
    END;
    CREATE TRIGGER route_slug_slide_update AFTER UPDATE OF draft ON office_slide_decks WHEN old.draft IS NOT new.draft BEGIN
      ${remove(`NOT EXISTS (SELECT 1 FROM json_each(new.draft, '$.slides') AS kept WHERE json_extract(kept.value, '$.id') = ${address})`)}
      ${additions}
    END;
    CREATE TRIGGER route_slug_slide_delete AFTER DELETE ON office_slide_decks BEGIN
      ${remove()}
    END;
    INSERT INTO route_slug_sources VALUES ('slide');
  `);
}
