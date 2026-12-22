import assert from 'node:assert/strict';
import test from 'node:test';
import { bindNotificationCommands } from './notifications.ts';

test('the notification retry card names the notification and refuses a removed one', async () => {
  type Notifications = Parameters<typeof bindNotificationCommands>[0];
  let entry: unknown = { title: 'Backup finished', body: 'All files copied.' };
  const commands = bindNotificationCommands({
    service: { find: () => entry },
    navigation: { acknowledge: () => assert.fail('Retry preview must not acknowledge navigation') },
  } as unknown as Notifications);
  const retry = commands.find(({ info }) => info.id === 'notification.retry')!;
  const caller = { actor: 'agent', origin: 'ai-run', scope: 'test', turn: 'test' } as Parameters<typeof retry.prepare>[1];
  const card = () => retry.prepare({ id: 'event-1' }, caller).approval!();
  const preview = await card();
  assert.equal(preview.detail, 'Backup finished');
  assert.deepEqual(preview.rows, [{ label: 'Delivers to', value: 'Desktop notification' }, { label: 'Message', value: 'All files copied.' }]);
  entry = { title: 'Long report', body: 'word '.repeat(600) + 'the very last words' };
  assert.ok((await card()).rows?.[1]?.value.endsWith('the very last words'));
  entry = undefined;
  await assert.rejects(async () => card(), /Notification not found\./u);
});
