import { checkUnavailable } from './check-unavailable.mjs';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { createFixture } from './fixture.mjs';
import { captureFailure, publish } from './artifacts.mjs';

export async function buildCatalog(directory) {
  const fixture = await createFixture(directory, 'catalog');
  try {
    const rows = await fixture.turn(async ({ catalog, inventory }) => {
      const { unavailable } = await inventory();
      await publish(join(directory, 'tool-gaps.json'), unavailable);
      checkUnavailable(unavailable);
      return catalog();
    });
    const db = new DatabaseSync(join(fixture.host.profile, 'app.db'), { readOnly: true, timeout: 5000 });
    try {
      assert.equal(db.prepare("SELECT count(*) AS n FROM command_operations WHERE actor = 'agent'").get().n, 0,
        'Inventory invoked a command');
    } finally { db.close(); }
    for (const name of ['execute_delegated_tool', 'calendar.create', 'plugin.load', 'skill.read', 'mcp__ainsep-browser__browser_list_tabs']) {
      assert(rows.some((row) => row.name === name && row.available), 'Live fixture is missing ' + name);
    }
    assert(rows.some(({ available }) => !available), 'Unavailable rows were dropped');
    await publish(join(directory, 'tool-catalog.json'), rows);
    return rows;
  } catch (error) {
    await captureFailure(fixture.page, directory, 'catalog');
    throw error;
  } finally { await fixture.close(); }
}

if (import.meta.main) await buildCatalog(process.argv[2]);
