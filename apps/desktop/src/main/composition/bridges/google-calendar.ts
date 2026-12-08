import { existsSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { CalendarConnection, CalendarSyncProvider } from '@difm/contracts';
import { rememberSecret } from '../../../contracts/redaction.ts';
import { bindDesktopMcpVault } from './vault-mcp.ts';
import type { ServicePorts } from '../ports.ts';
import type { DatabaseSync } from 'node:sqlite';

export async function bindCalendarSync(ports: ServicePorts, db: DatabaseSync) {
  if (ports.calendarProvider) return { provider: ports.calendarProvider, connection: ports.calendarConnection };
  const entry = path.join(ports.bundledDir, 'google-calendar', 'sync.mjs');
  if (!existsSync(entry)) return {};
  const report = ports.diagnostics?.record ?? (() => {});
  const input = { fetch: ports.fetch, env: ports.env, openBrowser: (url: string) => ports.shell.openExternal(url),
    rememberSecret, report,
    vault: bindDesktopMcpVault({ db, userData: ports.userData, env: ports.env }) };
  try {
    const plugin = await import(pathToFileURL(entry).href) as {
      bindGoogleCalendar(host: typeof input): { provider: CalendarSyncProvider; connection: CalendarConnection };
    };
    return plugin.bindGoogleCalendar(input);
  } catch (error) {
    report({ operation: 'calendar.load_sync_plugin', error });
    return {};
  }
}
