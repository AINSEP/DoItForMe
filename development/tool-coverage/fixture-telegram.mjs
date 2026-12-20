import assert from 'node:assert/strict';

export const credential = '42:tool_coverage_bot_fixture_credential';
const chat = { id: 81, type: 'private' };

export function telegramFixture() {
  const updates = [];
  const attachments = [];
  const polls = [];
  let messageId = 100;
  const send = (text) => updates.push({
    update_id: updates.length + 1,
    message: { message_id: ++messageId, date: Math.floor(Date.now() / 1000), chat,
      from: { id: chat.id, is_bot: false }, text },
  });
  const methods = {
    getMe: () => ({ id: 42, is_bot: true, username: 'tool_coverage_bot' }),
    getWebhookInfo: () => ({ url: '' }),
    getUpdates: async (request) => {
      const { offset = 0 } = await request.json();
      const messages = updates.filter(({ update_id }) => update_id >= offset);
      polls.push({ offset, ids: messages.map(({ update_id }) => update_id) });
      return messages;
    },
    sendMessage: () => ({ chat, message_id: ++messageId }),
    sendDocument: async (request) => {
      const body = await request.formData();
      const file = body.get('document');
      attachments.push({ chatId: body.get('chat_id'), name: file.name, mime: file.type, content: await file.text() });
      return { chat, message_id: ++messageId };
    },
  };
  async function respond(request) {
    assert.equal(request.method, 'POST');
    const prefix = '/bot' + credential + '/';
    assert(request.url.startsWith(prefix));
    const method = request.url.slice(prefix.length);
    assert(Object.hasOwn(methods, method), 'Unexpected Telegram fixture method ' + method);
    const body = new Request('http://127.0.0.1' + request.url, {
      method: 'POST', headers: request.headers, body: request, duplex: 'half',
    });
    return JSON.stringify({ ok: true, result: await methods[method](body) });
  }
  return { send, respond, attachments, polls };
}
