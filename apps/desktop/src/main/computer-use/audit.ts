import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { ComputerImage, ComputerUseAudit } from '../../contracts/computer-use.ts';

export function validateComputerImage(image: ComputerImage, limit: number) {
  if (!['image/png', 'image/jpeg'].includes(image.mimeType) || image.data.length > limit ||
      !/^[A-Za-z0-9+/]+={0,2}$/u.test(image.data)) throw new Error('The window screenshot could not be recorded.');
  return image;
}

export function computerThumbnail(image: ComputerImage) {
  validateComputerImage(image, 120_000);
  return `data:${image.mimeType};base64,${image.data}`;
}

export function createComputerAudit(db: DatabaseSync) {
  db.exec(`CREATE TABLE IF NOT EXISTS computer_use_audit (
    id TEXT PRIMARY KEY, at INTEGER NOT NULL, operation TEXT NOT NULL, app TEXT NOT NULL,
    status TEXT NOT NULL, thumbnail TEXT
  ) STRICT`);
  const insert = db.prepare('INSERT INTO computer_use_audit VALUES (?, ?, ?, ?, ?, ?)');
  const update = db.prepare('UPDATE computer_use_audit SET status = ?, thumbnail = ? WHERE id = ?');
  const select = db.prepare('SELECT * FROM computer_use_audit ORDER BY rowid DESC LIMIT 24');
  db.exec("UPDATE computer_use_audit SET status = 'interrupted' WHERE status = 'started'");
  return {
    start(operation: string, app: string) {
      const id = randomUUID();
      insert.run(id, Date.now(), operation, app, 'started', null);
      return id;
    },
    finish: (id: string, status: string, thumbnail: string | null) => { update.run(status, thumbnail, id); },
    recent: () => select.all() as ComputerUseAudit[],
  };
}
