import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it, type TestContext } from 'node:test';
import { bindAgentScan, openCodeProviderIds } from '@difm/chat/adapters';

async function openCodeHome(test: TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'difm-opencode-'));
  test.after(() => rm(root, { recursive: true, force: true }));
  const config = join(root, 'config', 'opencode');
  const data = join(root, 'data', 'opencode');
  await mkdir(config, { recursive: true });
  await mkdir(data, { recursive: true });
  return { env: { XDG_CONFIG_HOME: join(root, 'config'), XDG_DATA_HOME: join(root, 'data') }, config, data };
}

function modelProbe({ id }: { id: string }) {
  const ids = id === 'opencode' ? ['authed/demo', 'subq/savant-1.4', 'catalog-only/model'] : [`${id}-model`];
  return { models: ids.map((model) => ({ id: model, label: 'Model', reasoning: [] })) };
}

it('lists providers from auth.json and the OpenCode config files', async (test) => {
  const { env, config, data } = await openCodeHome(test);
  await writeFile(join(data, 'auth.json'), JSON.stringify({ authed: { apiKey: 'sk-secret' } }));
  await writeFile(join(config, 'opencode.json'), JSON.stringify({ provider: { 'from-json': {} } }));
  await writeFile(join(config, 'opencode.jsonc'), `{
    // Hand-configured provider; its options must never reach the picker.
    "provider": { "subq": { "options": { "apiKey": "sk-secret", "baseURL": "https://internal.example//v1", "note": "keep, } this" } } },
    /* A trailing comma followed by a comment is still a trailing comma. */
  }`);
  assert.deepEqual(await openCodeProviderIds(env), ['authed', 'from-json', 'subq']);

  const inventory = bindAgentScan({
    providers: () => openCodeProviderIds(env),
    resolveLaunch: ({ def }) => ({ launchPath: def.id === 'opencode' ? '/test/bin/opencode' : null }),
    probeModels: async ({ def }) => modelProbe(def),
  });
  const opencode = (await inventory({ rescan: false })).find(({ id }) => id === 'opencode');
  assert.deepEqual(opencode?.models.map(({ id }) => id), ['authed/demo', 'subq/savant-1.4']);
  assert.doesNotMatch(JSON.stringify(opencode), /sk-secret|internal\.example/u);
});

for (const [name, lineEnding] of Object.entries({ CR: '\r', LF: '\n', CRLF: '\r\n' })) {
  it(`lists JSONC providers after a ${name} line comment and preserves quoted markers`, async (test) => {
    const { env, config } = await openCodeHome(test);
    const source = ['{', '  // Provider config', '  "provider": { "demo//provider": {}, "demo/*provider*/": {} }', '}'];
    await writeFile(join(config, 'opencode.jsonc'), source.join(lineEnding));
    assert.deepEqual(await openCodeProviderIds(env), ['demo//provider', 'demo/*provider*/']);
  });
}

it('keeps providers from valid sources when an OpenCode config is malformed', async (test) => {
  const { env, config, data } = await openCodeHome(test);
  assert.deepEqual(await openCodeProviderIds(env), []);
  await writeFile(join(data, 'auth.json'), JSON.stringify({ authed: {} }));
  await writeFile(join(config, 'opencode.json'), '{ "provider": { "subq": ');
  assert.deepEqual(await openCodeProviderIds(env), ['authed']);
  await writeFile(join(config, 'opencode.jsonc'), '{ "provider": { "from-jsonc": {} } }');
  assert.deepEqual(await openCodeProviderIds(env), ['authed', 'from-jsonc']);
  await writeFile(join(data, 'auth.json'), '{ "authed": ');
  assert.deepEqual(await openCodeProviderIds(env), ['from-jsonc']);
});
