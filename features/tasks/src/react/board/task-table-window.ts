import { useState, type UIEvent } from 'react';
import './task-table.css';

const rowHeight = 32;
const viewportRows = 12;
const overscan = 4;

export function useTaskTableWindow({ rowCount, taskRows, editable, label }: {
  rowCount: number; taskRows: boolean; editable: boolean; label: string;
}) {
  const [first, setFirst] = useState(0);
  const virtual = taskRows && !editable && rowCount > viewportRows;
  const start = virtual ? Math.max(0, Math.min(first, rowCount - viewportRows) - overscan) : 0;
  const end = virtual ? Math.min(start + viewportRows + 2 * overscan, rowCount) : rowCount;
  const onScroll = (event: UIEvent<HTMLDivElement>) => setFirst(Math.floor(event.currentTarget.scrollTop / rowHeight));
  return {
    start, end, virtual,
    before: start * rowHeight, after: (rowCount - end) * rowHeight,
    className: taskRows ? 'difm-data-table difm-bound-task-table' : 'difm-data-table',
    viewportProps: virtual ? { tabIndex: 0, role: 'region', 'aria-label': label, onScroll, 'data-virtual': true } : {},
  };
}
