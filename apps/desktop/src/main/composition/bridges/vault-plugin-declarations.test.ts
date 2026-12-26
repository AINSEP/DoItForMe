import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { InstalledPackage } from '../../../contracts/plugins.ts';
import { makeReporter } from '../diagnostics/reporter.ts';
import type { PluginPackages } from './extensions-adapters.ts';
import { pluginKeyDeclarations } from './vault-plugin-declarations.ts';

const plugin = { id: 'fixture-plugin', name: 'Fixture', enabled: true, bundled: false, family: 'agent', files: ['plugin.json'], mcpServers: [] } as unknown as InstalledPackage;

function fixture(manifest: () => string | undefined, installed = plugin) {
  const unreadable = () => { throw Object.assign(new Error('unreadable fixture'), { code: 'DIFM_PLUGIN_FILE' }); };
  const packages = {
    list: () => [installed], get: () => installed, file: async () => manifest() ?? unreadable(),
  } as unknown as PluginPackages;
  const incidents: { operation: string; cause?: string }[] = [];
  const { reporter } = makeReporter({ ports: {}, version: '1.0.0', persist: ({ operation, cause }) => { incidents.push({ operation, cause }); } });
  const report = ({ operation, error }: { operation: string; error: unknown }) => { reporter.record({ operation, step: operation, error }); };
  return { incidents, list: () => pluginKeyDeclarations(packages, report) };
}

void test('a broken plugin manifest is recorded once, with a fixed cause, until it reads again', async (t) => {
  const warning = t.mock.method(console, 'warn', () => {});
  let manifest: string | undefined = JSON.stringify({ extensions: { jini: { credentialCards: [{ providerId: 'x' }] } } });
  const { incidents, list } = fixture(() => manifest);
  const broken = { operation: 'vault.read-plugin-credentials', cause: 'Error(DIFM_PLUGIN_CARDS)' };
  await list();
  await list();
  assert.deepEqual(incidents, [broken]);
  assert.match(String(warning.mock.calls[0]?.arguments.at(-1)), /target must be non-empty text/u);
  manifest = '{}';
  await list();
  manifest = undefined;
  await list();
  assert.deepEqual(incidents, [broken, { ...broken, cause: 'Error(DIFM_PLUGIN_FILE)' }]);
});

void test('a plugin with no connection card records nothing', async () => {
  const { incidents, list } = fixture(() => '{}');
  assert.deepEqual(await list(), []);
  assert.deepEqual(incidents, []);
});

void test('a manifestless skill package has no credentials to read', async () => {
  const { incidents, list } = fixture(() => assert.fail('unexpected manifest read'), { ...plugin, files: ['skills/example/SKILL.md'] });
  assert.deepEqual(await list(), []);
  assert.deepEqual(incidents, []);
});
