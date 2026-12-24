import { QueryParams } from './query-params.ts';
import { pageQueryAllows } from './page-query.ts';

/** The run event carries a route, never an arbitrary URL. Record authorization stays in main. */
export function isAgentPageDestination(page: string) {
  const [route, query] = page.split('?', 2);
  if (!route || !/^[a-z][\w-]*(?:\/[\w-]+)*$/u.test(route)) return false;
  if (query === undefined) return true;
  const params = [...new QueryParams(query)];
  if (!params.length || !goTogether(route, params.map(([key]) => key))) return false;
  return params.every(([key, value]) => pageQueryAllows(route, key, value));
}

/** Two pages read one name only in company: an action item's view needs the item, and a schedule run stands alone. */
function goTogether(route: string, names: string[]) {
  if (route === 'action-items') return names.includes('item');
  return route !== 'schedules' || !names.includes('run') || names.length === 1;
}
