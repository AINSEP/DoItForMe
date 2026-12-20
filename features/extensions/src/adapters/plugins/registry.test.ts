import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { createPluginRegistry } from './registry.ts';

test('new installs are enabled and updates respect an explicit disable', () => {
  using db = new DatabaseSync(':memory:');
  const registry = createPluginRegistry({ db, trash: { initialize: () => {}, live: () => '1' } });
  const record = {
    id: 'fixture', name: 'Fixture', version: '1.0.0', family: 'agent' as const,
    root: '/fixture', description: '', files: [], skills: [], mcpServers: [],
  };
  registry.publish(record);
  assert.equal(registry.get(record)?.enabled, true);
  registry.toggle({ id: record.id, enabled: false });
  registry.publish({ ...record, version: '2.0.0' });
  assert.equal(registry.get(record)?.enabled, false);
});

test('an installed FFmpeg plugin is listed and can be resolved', () => {
  using db = new DatabaseSync(':memory:');
  const registry = createPluginRegistry({ db, trash: { initialize: () => {}, live: () => '1' } });
  const record = {
    id: 'ffmpeg-transcode', name: 'FFmpeg Transcode', version: '1.0.0', family: 'agent' as const,
    root: '/fixture', description: '', files: [], skills: [], mcpServers: [],
  };
  registry.publish(record);
  assert.equal(registry.get(record)?.id, record.id);
  assert.deepEqual(registry.list().map(({ id }) => id), [record.id]);
});
