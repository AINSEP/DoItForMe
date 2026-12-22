import { QueryParams } from './query-params.ts';
import { z } from 'zod';
import { FILES_PANEL_ID, fileItemKey } from './files.ts';
import { readWorkspaceContext, sectionsFor } from './workspace-context.ts';

const isFileRoute = (route: string) => route === FILES_PANEL_ID || route === 'files';
const isAddress = (value: string) => /^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(value) && value.length <= 512;

function fileQuery([key, value]: [string, string]) {
  switch (key) {
    case 'folder': return isAddress(value);
    case 'item': return fileItemKey.safeParse(value).success || /^(library|office|deck|page):[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(value);
    case 'tab': return value === 'viewer' || value === 'add';
    case 'all': return value === '1';
    default: return false;
  }
}

function calendarQuery([key, value]: [string, string]) {
  return key === 'date' ? z.iso.date().safeParse(value).success
    : key === 'event' && value.length > 0 && value.length <= 519;
}

/** The run event carries a route, never an arbitrary URL. Record authorization stays in main. */
export function isAgentPageDestination(page: string) {
  const [route, query] = page.split('?', 2);
  if (!route || !/^[a-z][\w-]*(?:\/[\w-]+)*$/u.test(route)) return false;
  if (query === undefined) return true;
  const params = [...new QueryParams(query)];
  if (!params.length) return false;
  if (route === 'calendar') return params.every(calendarQuery);
  return queryAllowed(route, params);
}

function queryAllowed(route: string, params: [string, string][]) {
  const special = recordQueryAllowed(route, params);
  if (special !== undefined) return special;
  if (isFileRoute(route)) return params.every(fileQuery);
  const allowed = sectionsFor(readWorkspaceContext('#/' + route)?.page ?? 'chat');
  return params.every(([key, value]) => key === 'tab' ? allowed.includes(value) : ['id', 'view', 'task'].includes(key) && isAddress(value));
}

function recordQueryAllowed(route: string, params: [string, string][]) {
  if (route === 'action-items') return params.some(([key]) => key === 'item')
    && params.every(([key, value]) => key === 'item' ? isAddress(value) : key === 'view' && ['evidence', 'details'].includes(value));
  if (route === 'schedules' && params.some(([key]) => key === 'run')) {
    return params.length === 1 && params.every(([key, value]) => key === 'run' && isAddress(value));
  }
}
