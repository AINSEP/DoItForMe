import { taskPriority } from '@difm/contracts';
import type { TaskUi } from '../ui.ts';
import './priority-indicator.css';

const priorities = {
  high: { icon: 'arrow-up-double-line', label: 'High priority' },
  normal: { icon: 'arrow-up-s-line', label: 'Normal priority' },
  low: { icon: 'arrow-down-s-line', label: 'Low priority' },
  none: { icon: 'subtract-line', label: 'No priority' },
} as const;

export function PriorityIndicator({ ui, value }: { ui: Pick<TaskUi, 'Glyph' | 'useT'>; value?: string }) {
  const { Glyph, useT } = ui;
  const t = useT();
  const priority = taskPriority.safeParse(value).data ?? 'none';
  const { icon, label } = priorities[priority];
  const text = t(label);
  return <span className="difm-task-priority" data-priority={priority} role="img" aria-label={text} title={text}>
    <Glyph name={icon} size={16} />
  </span>;
}
