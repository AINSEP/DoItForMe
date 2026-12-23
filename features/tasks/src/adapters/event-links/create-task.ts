import type { DatabaseSync } from 'node:sqlite';
import { taskCreateInput } from '@difm/contracts';
import type { EventLink, MappedEvent } from '../../core/event-links/types.ts';
import type { TaskService } from '../tasks/service.ts';
import { validateFields } from '../tasks/types.ts';

export class EventTaskRefusal extends Error {
  readonly reason: 'target-unavailable' | 'unusable-fields';

  constructor(reason: EventTaskRefusal['reason']) {
    super(reason);
    this.reason = reason;
  }
}

function taskInput(tasks: TaskService, link: EventLink, fields: MappedEvent['fields']) {
  const target = tasks.types.list().find(({ id, enabled }) => id === link.targetId && enabled);
  if (!target) throw new EventTaskRefusal('target-unavailable');
  if (!fields) throw new EventTaskRefusal('unusable-fields');
  const input = taskCreateInput.safeParse({ typeId: target.id, title: fields.title, reason: fields.details, priority: link.priority });
  if (!input.success) throw new EventTaskRefusal('unusable-fields');
  try {
    validateFields({ type: target, fields: link.priority ? { priority: link.priority } : {} });
  } catch (error) {
    if (error instanceof Error) throw new EventTaskRefusal('unusable-fields');
    throw error;
  }
  return input.data;
}

export function bindEventTaskCreation(db: DatabaseSync, tasks: TaskService) {
  const source = db.prepare('INSERT INTO task_event_sources (task_id, link_id, link_name, labels) VALUES (?, ?, ?, ?)');
  return (link: EventLink, fields: MappedEvent['fields']) => {
    const input = taskInput(tasks, link, fields);
    tasks.create({ input, actor: 'user', record: ({ task }) => {
      source.run(task.id, link.id, link.name, JSON.stringify(link.labels ?? []));
    } });
  };
}
