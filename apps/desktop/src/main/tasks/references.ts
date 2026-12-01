import type { DatabaseSync } from 'node:sqlite';
import type { z } from 'zod';
import type { ReferenceData, referenceWriteInput } from '../../contracts/tasks.ts';

export function createTaskReferences({ db, now }: { db: DatabaseSync; now: () => string }) {
  const answers = db.prepare("SELECT key, answer, NULLIF(scope, '') AS typeId FROM saved_answers WHERE scope = '' OR scope = ? ORDER BY scope DESC, key");
  const sites = db.prepare('SELECT domain, notes, updated_at AS updatedAt FROM site_notes ORDER BY domain');
  const site = db.prepare('SELECT domain, notes, updated_at AS updatedAt FROM site_notes WHERE domain = ?');
  const facts = db.prepare('SELECT key, value, source FROM facts ORDER BY key');
  const putAnswer = db.prepare(`INSERT INTO saved_answers (scope, key, answer) VALUES (?, ?, ?)
    ON CONFLICT(scope, key) DO UPDATE SET answer = excluded.answer`);
  const putSite = db.prepare(`INSERT INTO site_notes (domain, notes, updated_at) VALUES (?, ?, ?)
    ON CONFLICT(domain) DO UPDATE SET notes = excluded.notes, updated_at = excluded.updated_at`);
  const putFact = db.prepare(`INSERT INTO facts (key, value, source) VALUES (?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, source = excluded.source`);
  return {
    answers: ({ typeId }: { typeId?: string }) => answers.all(typeId ?? '') as ReferenceData['answers'],
    site: ({ domain }: { domain: string }) => (site.get(domain) as ReferenceData['sites'][number] | undefined) ?? null,
    sites: () => sites.all() as ReferenceData['sites'],
    facts: () => facts.all() as ReferenceData['facts'],
    save: (input: z.infer<typeof referenceWriteInput>) => {
      switch (input.kind) {
        case 'answer': putAnswer.run(input.typeId ?? '', input.key, input.value); break;
        case 'site': putSite.run(input.domain, input.value, now()); break;
        case 'fact': putFact.run(input.key, input.value, input.source); break;
      }
    },
  };
}
