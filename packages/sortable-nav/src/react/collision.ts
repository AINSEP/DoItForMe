/**
 * @file Which group or item a drag is over. A group drag only sees groups: the one under the
 * pointer, else the nearest. An item drag sees the item under the pointer first, then the group
 * under it (its heading, or a closed group), then the nearest item. Keyboard drags have no pointer,
 * so they always take the nearest one.
 */
import {
  closestCenter, pointerWithin, type CollisionDetection, type DroppableContainer, type KeyboardCoordinateGetter, type UniqueIdentifier,
} from '@dnd-kit/core';
import { parseSortableHandle } from '../index.js';

const kindOf = (id: UniqueIdentifier) => parseSortableHandle({ handle: String(id) })?.kind;
const ofKind = (containers: DroppableContainer[], kind: 'group' | 'item') => containers.filter(({ id }) => kindOf(id) === kind);

export const sortableCollision: CollisionDetection = (args) => {
  const groups = ofKind(args.droppableContainers, 'group');
  if (kindOf(args.active.id) === 'group') {
    const overGroup = pointerWithin({ ...args, droppableContainers: groups });
    return overGroup.length ? overGroup : closestCenter({ ...args, droppableContainers: groups });
  }
  const items = ofKind(args.droppableContainers, 'item');
  const overItem = pointerWithin({ ...args, droppableContainers: items });
  if (overItem.length) return overItem;
  const overGroup = pointerWithin({ ...args, droppableContainers: groups });
  return overGroup.length ? overGroup : closestCenter({ ...args, droppableContainers: items });
};

const directions: Record<string, 1 | -1> = { ArrowDown: 1, ArrowUp: -1 };

/**
 * Arrow keys move a keyboard drag to the center of the next group (group drags) or item (item
 * drags) above or below, so the collision above picks exactly that one.
 */
export const sortableKeyboardCoordinates: KeyboardCoordinateGetter = (event, { context }) => {
  const direction = directions[event.code];
  const { active, collisionRect, droppableContainers } = context;
  if (!direction || !active || !collisionRect) return undefined;
  event.preventDefault();
  const kind = kindOf(active.id) ?? 'item';
  const center = collisionRect.top + collisionRect.height / 2;
  const next = ofKind(droppableContainers.getEnabled(), kind)
    .flatMap(({ id, rect }) => (id !== active.id && rect.current ? [rect.current] : []))
    .filter((rect) => (rect.top + rect.height / 2 - center) * direction > 1)
    .sort((a, b) => (a.top - b.top) * direction)[0];
  if (!next) return undefined;
  return { x: next.left, y: next.top + next.height / 2 - collisionRect.height / 2 };
};
