export function record({ value }) {
    return value !== null && typeof value === 'object' && !Array.isArray(value) ? value : undefined;
}
export function telegramId({ value }) {
    return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? String(value) : undefined;
}
function replyAddress({ value }) {
    const reply = record({ value });
    const messageId = telegramId({ value: reply?.['message_id'] });
    const from = record({ value: reply?.['from'] });
    const userId = telegramId({ value: from?.['id'] });
    return messageId && userId ? { messageId, userId } : undefined;
}
function privatePeer({ message }) {
    const from = record({ value: message['from'] });
    const chat = record({ value: message['chat'] });
    const chatId = telegramId({ value: chat?.['id'] });
    const userId = telegramId({ value: from?.['id'] });
    if (chat?.['type'] !== 'private' || !chatId || chatId !== userId || from?.['is_bot'] !== false)
        return;
    return { chatId, userId };
}
function privateMessage({ message }) {
    const peer = privatePeer({ message });
    if (!peer || message['sender_chat'] || message['forward_origin'] || message['via_bot'])
        return;
    const voice = record({ value: message['voice'] });
    const at = message['date'] * 1000;
    const id = voice?.['file_id'];
    if (typeof id === 'string' && /^[a-zA-Z0-9_-]{1,128}$/u.test(id) && Number.isSafeInteger(at) && at > 0)
        return { ...peer, text: '', voice: { id, at } };
    const text = message['text'];
    if (typeof text !== 'string' || !text.trim() || text.length > 512)
        return;
    return { ...peer, text, replyTo: replyAddress({ value: message['reply_to_message'] }) };
}
export function parseUpdate({ value }) {
    const update = record({ value });
    const id = telegramId({ value: update?.['update_id'] });
    if (!id)
        return;
    const message = record({ value: update?.['message'] });
    const date = message?.['date'];
    const at = Number.isSafeInteger(date) && date > 0 ? date * 1000 : undefined;
    return { cursor: Number(id), at, message: message && privateMessage({ message }) };
}
