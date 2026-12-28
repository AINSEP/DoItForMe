import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { it } from 'node:test';
import type { Notification, NotificationConstructorOptions } from 'electron';
import { createChatTransport } from '@difm/chat/react';
import { blankSlide, defaultDeckStyle, MAX_CHAT_PROMPT_LENGTH } from '@difm/contracts';
import { slideDocument } from '@jini-ai/office/slides';
import { JSDOM } from 'jsdom';
import { interpolate } from '../renderer/i18n/index.ts';
import { bindDesktopNotificationChannel } from './composition/bridges/notification-native.ts';
import { nativeText } from './localized-dialog.ts';

const template = '{name}/{missing}/{empty}/{{name}}/{missing-key}';
const vars = Object.freeze({ name: '$&', empty: '', missing: undefined }) as unknown as Record<string, string>;
const interpolated = '$&/{missing}//{$&}/{missing-key}';
const special = `A & <B> "C" 'D'`;

it('renderer interpolation preserves missing placeholders, empty values, and literal replacements', () => {
  assert.equal(interpolate(template, vars), interpolated);
  assert.equal(interpolate('{toString}/{constructor}/{missing}'), '{toString}/{constructor}/{missing}');
  assert.equal(interpolate('{count}', { count: 0 }), '0');
});

it('renderer interpolation uses explicitly supplied values for prototype-named tokens', () => {
  assert.equal(interpolate('{constructor}/{toString}', { constructor: 'supplied' }), 'supplied/{toString}');
});

it('native dialog interpolation preserves missing placeholders and empty values', () => {
  const translate = nativeText({
    read: () => undefined, set: () => {}, restore: () => {}, setAll: () => {},
  }, () => 'en');
  assert.equal(translate(template, vars), interpolated);
  assert.equal(translate('{toString}/{missing}'), '{toString}/{missing}');
});

it('Windows toast emits the same text when XML uses named quote entities', async () => {
  let toastXml: string | undefined;
  class Toast extends EventEmitter {
    static isSupported() { return true; }
    constructor(options: NotificationConstructorOptions) {
      super();
      toastXml = options.toastXml;
    }
    show() { this.emit('show'); }
  }
  const { channel } = bindDesktopNotificationChannel({
    Notification: Toast as unknown as typeof Notification,
    platform: 'win32', setWindowsAppId: () => {}, open: () => {},
  });
  await channel.send({ deliveryId: 'test', event: {
    id: 'test', name: 'task-done', at: 0, title: special, body: special,
    severity: 'normal', target: { kind: 'inbox' },
  } });
  assert.ok(toastXml);
  const { window } = new JSDOM(toastXml, { contentType: 'text/xml' });
  try {
    assert.deepEqual(Array.from(window.document.querySelectorAll('text'), (node) => node.textContent), [special, special]);
  } finally {
    window.close();
  }
  const xmlEntities = 'A &amp; &lt;B&gt; &quot;C&quot; &apos;D&apos;';
  assert.ok(toastXml.includes('<text>' + xmlEntities + '</text><text>' + xmlEntities + '</text>'));
});

it('chat fallback interpolates the prompt limit in the English error', async () => {
  const transport = createChatTransport({ bridge: { cancel: async () => {}, viewChanged: () => {} }, threadId: 'chat' });
  await assert.rejects(transport.startRun({
    signal: new AbortController().signal, agentId: 'synthetic', conversationId: 'chat',
    history: [{ id: 'prompt', role: 'user', content: 'x'.repeat(MAX_CHAT_PROMPT_LENGTH + 1) }],
  }, { onEvent: () => {}, onDone: () => {}, onError: () => {} }), {
    message: 'Messages are limited to ' + MAX_CHAT_PROMPT_LENGTH.toLocaleString('en') + ' characters.',
  });
});

it('slide HTML serializes numeric entity bytes in exported chrome', () => {
  const html = slideDocument({
    css: '', body: '<p>Body</p>', content: blankSlide('title', special),
    style: { ...defaultDeckStyle, header: '<header>{{ title }}</header>' },
    index: 0, total: 1, title: 'Deck', images: {},
  });
  assert.ok(html.endsWith('<header>A &#38; &#60;B&#62; &#34;C&#34; &#39;D&#39;</header><p>Body</p></div></body></html>'));
});
