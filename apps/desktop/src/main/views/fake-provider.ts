import type { DatabaseSync } from 'node:sqlite';
import type { SimulationInput } from '../../contracts/plugin-pages.ts';

export function bindSimulatedProvider(db: DatabaseSync) {
  db.exec('CREATE TABLE IF NOT EXISTS simulated_effect_deliveries (receipt TEXT PRIMARY KEY, destination TEXT, message TEXT) STRICT');
  const deliver = db.prepare('INSERT INTO simulated_effect_deliveries VALUES (?, ?, ?)');
  return async ({ destination, message, response }: SimulationInput, receipt: string) => {
    deliver.run(receipt, destination, message);
    if (response === 'lost') throw new Error('The simulated provider lost its acknowledgement.');
  };
}
