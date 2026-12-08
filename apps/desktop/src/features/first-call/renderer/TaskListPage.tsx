import { TaskListPage as Pagination } from '@difm/tasks/react';
import type { ComponentProps } from 'react';
import { IconButton } from '../../../renderer/shared/IconButton.tsx';
import { useFormats } from '../../../renderer/i18n/index.ts';

const ui = { IconButton, useFormats };
export function TaskListPage(props: Omit<ComponentProps<typeof Pagination>, 'ui'>) {
  return <Pagination {...props} ui={ui} />;
}
export { taskPageSize } from '@difm/tasks/react';
