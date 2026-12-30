import { appendFileSync, existsSync } from 'node:fs';
import path from 'node:path';

// The isolated host uses the same desktop sink contract that its browser adapter supplies.
// This is a disposable receiver, not proof that macOS displayed a native banner.
export function demoNotificationReceiver({ dataDir, failOnce }) {
  const journal = path.join(dataDir, 'eval-desktop-receiver.jsonl');
  let failed = false;
  return { bindNative: () => ({
    activate() {},
    channel: {
      async send({ deliveryId, event }) {
        if (!existsSync(journal)) failed = false;
        const target = event.id.startsWith('schedule-delivery:') &&
          /\bbring the demo adapter\b/i.test([event.title, event.body, event.bannerBody].join(' '));
        const reject = failOnce && target && !failed;
        if (reject) failed = true;
        const outcome = reject ? 'permanent-failure' : 'delivered';
        appendFileSync(journal, JSON.stringify({ deliveryId, eventId: event.id, cursor: event.target.cursor,
          title: event.title, target, outcome }) + '\n', { mode: 0o600 });
        return { kind: outcome };
      },
    },
  }) };
}
