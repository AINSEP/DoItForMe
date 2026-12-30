import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { CommandRefusal } from '@difm/commands';
import type { MessageDraftState } from '@difm/contracts';

export type StoredDraftFile = { id: string; name: string; mime: string; size: number; sha256: string };
export type StoredDraft = {
  id: string; channel: string; pairingId: string; text: string; files: StoredDraftFile[];
  revision: number; state: MessageDraftState; unsure: boolean; updatedAt: number;
};
type Row = Omit<StoredDraft, 'files' | 'unsure'> & { files: string; unsure: number };
type Content = Pick<StoredDraft, 'channel' | 'pairingId' | 'text' | 'files'>;
type Revision = { id: string; revision: number };

const retained = 200;
const columns = 'id, channel, pairing_id AS pairingId, text, files, revision, state, unsure, updated_at AS updatedAt';
const newest = 'ORDER BY updated_at DESC, rowid DESC';
const stale = () => new CommandRefusal('CHANGED', 'That draft changed. Read it again before editing, cancelling or sending it.');
const read = (row: Row): StoredDraft => ({ ...row, files: JSON.parse(row.files) as StoredDraftFile[], unsure: Boolean(row.unsure) });

function bindDraftReads(db: DatabaseSync) {
  const get = (id: string) => {
    const row = db.prepare(`SELECT ${columns} FROM message_drafts WHERE id = ?`).get(id) as Row | undefined;
    return row && read(row);
  };
  return {
    list: () => (db.prepare(`SELECT ${columns} FROM message_drafts ${newest} LIMIT ${retained}`).all() as Row[]).map(read),
    require: (id: string) => {
      const draft = get(id);
      if (!draft) throw new CommandRefusal('INPUT', 'There is no draft with that id. List drafts and choose one.');
      return draft;
    },
  };
}

/** The table is step 0007 of the app storage ledger. Every write names the revision it read. */
export function createMessageDrafts({ db, now = Date.now, newId = randomUUID }: { db: DatabaseSync; now?: () => number; newId?: () => string }) {
  // A send that was open when the app stopped may have arrived. It is never sent again on its own.
  db.prepare("UPDATE message_drafts SET state = 'unknown', unsure = 1 WHERE state = 'sending'").run();
  const reads = bindDraftReads(db);
  return {
    ...reads,
    create: ({ channel, pairingId, text, files }: Content) => {
      const id = newId();
      db.prepare("INSERT INTO message_drafts (id, channel, pairing_id, text, files, revision, state, unsure, updated_at) VALUES (?, ?, ?, ?, ?, 1, 'draft', 0, ?)")
        .run(id, channel, pairingId, text, JSON.stringify(files), now());
      db.prepare(`DELETE FROM message_drafts WHERE state IN ('sent', 'cancelled') AND id NOT IN (SELECT id FROM message_drafts ${newest} LIMIT ${retained})`).run();
      return reads.require(id);
    },
    /** Also brings back a cancelled draft, unless an earlier send of it may have arrived. */
    edit: ({ id, revision, pairingId, text, files }: Revision & Omit<Content, 'channel'>) => {
      const { changes } = db.prepare(`UPDATE message_drafts SET pairing_id = ?, text = ?, files = ?, state = 'draft', revision = revision + 1, updated_at = ?
        WHERE id = ? AND revision = ? AND (state = 'draft' OR (state = 'cancelled' AND unsure = 0))`)
        .run(pairingId, text, JSON.stringify(files), now(), id, revision);
      if (!changes) throw stale();
      return reads.require(id);
    },
    cancel: ({ id, revision }: Revision) => {
      const { changes } = db.prepare(`UPDATE message_drafts SET state = 'cancelled', revision = revision + 1, updated_at = ?
        WHERE id = ? AND revision = ? AND state IN ('draft', 'unknown')`).run(now(), id, revision);
      if (!changes) throw stale();
      return reads.require(id);
    },
    /** Only one caller can claim a revision, so a repeated run cannot send it twice. */
    claim: ({ id, revision }: Revision) => Boolean(db.prepare("UPDATE message_drafts SET state = 'sending', updated_at = ? WHERE id = ? AND revision = ? AND state = 'draft'")
      .run(now(), id, revision).changes),
    settle: ({ id, state }: { id: string; state: 'draft' | 'sent' | 'unknown' }) => {
      db.prepare("UPDATE message_drafts SET state = ?, unsure = ?, updated_at = ? WHERE id = ? AND state = 'sending'")
        .run(state, state === 'unknown' ? 1 : 0, now(), id);
    },
  };
}

export type MessageDrafts = ReturnType<typeof createMessageDrafts>;
