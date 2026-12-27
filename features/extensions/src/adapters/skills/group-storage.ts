import type { DatabaseSync } from 'node:sqlite';
import { CommandRefusal, revisionedInverses, StaleInverseError } from '@difm/commands';
import { skillGroup, type SkillGroup, type SkillGroupSave } from '@difm/contracts';
import { skillGroupText as text } from '../../core/skills-i18n.ts';
import type { ExtensionReporter } from '../../core/tool-failure.ts';
import type { TrashService } from '../ports.ts';
import type { TrashActor } from '../../core/ports.ts';
import { sqliteTransaction } from '../sqlite.ts';

export const skillGroupTrashKind = 'Skill group';
const collection = 'skillGroup';
const maxGroups = 30;

export type GroupTrash = TrashService & {
  restoreGroup: (id: string, actor: TrashActor['actor']) => string;
  groupWasDeleted: (id: string) => boolean;
};

type Ports = { db: DatabaseSync; now: () => number; newId: () => string; changed: () => void; report?: ExtensionReporter; trash: GroupTrash };
type Revision = { id: string; expectedRevision: number };
type Row = { id: string; name: string; members_json: string; revision: number };

function decodeGroup(row: Row, report?: ExtensionReporter): SkillGroup | undefined {
  try {
    const result = skillGroup.safeParse({ id: row.id, name: row.name, members: JSON.parse(row.members_json), revision: row.revision });
    if (result.success) return result.data;
    report?.({ operation: 'extensions.skill.group.decode', error: new Error('Unsupported skill group row.') });
  } catch (error) {
    const kind = error instanceof SyntaxError ? 'Invalid skill group JSON.' : 'Unreadable skill group row.';
    report?.({ operation: 'extensions.skill.group.decode', error: new Error(kind) });
  }
}

function groupReads({ db, report }: Pick<Ports, 'db' | 'report'>) {
  const live = db.prepare('SELECT id, name, members_json, revision FROM skill_groups WHERE deleted_at IS NULL ORDER BY name COLLATE NOCASE, id');
  const byId = db.prepare('SELECT id, name, members_json, revision FROM skill_groups WHERE id = ? AND deleted_at IS NULL');
  const deleted = db.prepare('SELECT id, name, members_json, revision FROM skill_groups WHERE id = ? AND deleted_at IS NOT NULL');
  const one = (row: unknown) => row ? decodeGroup(row as Row, report) : undefined;
  const list = () => (live.all() as Row[]).flatMap((row) => decodeGroup(row, report) ?? []);
  const find = (id: string) => one(byId.get(id));
  return { list, find, deleted: (id: string) => one(deleted.get(id)) };
}

function uniqueName(groups: SkillGroup[], name: string, id?: string) {
  if (groups.some((group) => group.id !== id && group.name.toLowerCase() === name.toLowerCase())) {
    throw new CommandRefusal('INPUT', text.duplicateName);
  }
}

function changedGroup() { return new CommandRefusal('CHANGED', text.reload); }

function bindGroupSaves({ db, now, newId, changed, trash }: Ports, reads: ReturnType<typeof groupReads>) {
  const insert = db.prepare('INSERT INTO skill_groups VALUES (?, ?, ?, 1, ?, ?, NULL)');
  const update = db.prepare(`UPDATE skill_groups SET name = ?, members_json = ?, revision = revision + 1, updated_at = ?
    WHERE id = ? AND revision = ? AND deleted_at IS NULL`);
  const save = (input: SkillGroupSave, validate: (previous?: SkillGroup) => void) => {
    const group = sqliteTransaction({ db, work: () => {
      const previous = input.id ? reads.find(input.id) : undefined;
      if (input.id && (!previous || input.expectedRevision !== previous.revision)) throw changedGroup();
      validate(previous);
      const active = reads.list();
      uniqueName(active, input.name, previous?.id);
      const { name, members } = input;
      const at = now();
      const encoded = JSON.stringify(members);
      if (!previous) {
        if (active.length >= maxGroups) throw new CommandRefusal('INPUT', text.limit);
        const id = newId();
        if (trash.groupWasDeleted(id)) throw changedGroup();
        insert.run(id, name, encoded, at, at);
        return { id, name, members, revision: 1 };
      }
      if (!update.run(name, encoded, at, previous.id, previous.revision).changes) throw changedGroup();
      return { id: previous.id, name, members, revision: previous.revision + 1 };
    } });
    changed();
    return group;
  };
  return { save };
}

function bindGroupTrash({ db, trash, now, changed }: Ports, reads: ReturnType<typeof groupReads>) {
  const mark = db.prepare('UPDATE skill_groups SET deleted_at = ?, updated_at = ?, revision = revision + 1 WHERE id = ?');
  trash.registerTable(collection, db, 'skill_groups', {
    title: 'name', kind: "'Skill group'", where: 'deleted_at IS NULL', changed,
    remove: (id) => { const at = now(); mark.run(at, at, id); },
    restore: (id) => {
      const group = reads.deleted(id);
      if (!group) throw new CommandRefusal('INPUT', text.unavailableGroup);
      const active = reads.list();
      if (active.length >= maxGroups) throw new CommandRefusal('INPUT', text.limit);
      uniqueName(active, group.name);
      mark.run(null, now(), id);
    },
  });
  const requireRevision = ({ id, expectedRevision }: Revision) => {
    const group = reads.find(id);
    if (!group || group.revision !== expectedRevision) throw changedGroup();
    return group;
  };
  return {
    requireRevision,
    remove: (input: Revision, actor: TrashActor) => {
      trash.move(collection, [input.id], actor, () => { requireRevision(input); });
      return { id: input.id };
    },
    restore: (id: string, actor: TrashActor['actor']) => {
      const group = reads.find(trash.restoreGroup(id, actor));
      if (!group) throw new CommandRefusal('INPUT', text.unavailableGroup);
      return group;
    },
  };
}

export function bindSkillGroupStorage(ports: Ports) {
  const reads = groupReads(ports);
  const { save } = bindGroupSaves(ports, reads);
  const trash = bindGroupTrash(ports, reads);
  const inverse = revisionedInverses((id) => reads.find(id)?.revision);
  return {
    ...reads, ...trash, save,
    undoSave: (expected: SkillGroup, previous: SkillGroup | undefined, actor: TrashActor) =>
      inverse(expected, previous?.revision, (expectedRevision) => {
        const revision = { id: expected.id, expectedRevision };
        try {
          if (previous) return save({ ...revision, name: previous.name, members: previous.members }, () => {}).revision;
          trash.remove(revision, actor);
        } catch (error) {
          if (error instanceof CommandRefusal) throw new StaleInverseError(error.message);
          throw error;
        }
      }),
  };
}
