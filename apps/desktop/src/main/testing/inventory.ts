import { createAppValues } from '../app-values.ts';
import { openDesktopDatabase } from '../desktop-database.ts';
import { migrateAppStorage } from '../app-storage-migrations.ts';

export async function openInventoryFixture(userData: string) {
  const { db, file } = openDesktopDatabase({ userData, name: 'app.db' });
  try {
    await migrateAppStorage({ db, file });
    return { close: () => db.close(), values: createAppValues({ db }) };
  } catch (error) {
    db.close();
    throw error;
  }
}
