import { bindAudio } from './audio.mjs';
import { parseUpdate, record, telegramId } from './telegram-message.mjs';
const messages = {
    token: 'Enter a valid Telegram bot token from BotFather.',
    conflict: 'Telegram polling is in use. Use a bot dedicated to this Do It For Me installation.',
    webhook: 'This bot has a webhook configured. Use a dedicated polling bot.',
    unavailable: 'Telegram is unavailable. Check the connection and try again.',
    invalid: 'Telegram returned an unexpected response.',
    denied: 'Telegram rejected the bot credential or request.',
};
export class TelegramError extends Error {
    reason;
    status;
    constructor({ reason, status }) {
        super(messages[reason]);
        this.reason = reason;
        this.status = status;
    }
}
function responseProblem({ status }) {
    if (status === 409)
        return new TelegramError({ reason: 'conflict', status });
    if (status >= 400 && status < 500 && status !== 429)
        return new TelegramError({ reason: 'denied', status });
    return new TelegramError({ reason: 'unavailable', status });
}
function bindRequest(ports) {
    return async ({ credential, method, signal, body = {} }) => {
        if (!/^[1-9]\d{0,15}:[\w-]{20,100}$/u.test(credential))
            throw new TelegramError({ reason: 'token' });
        const ms = method === 'getUpdates' ? 13_000 : body instanceof FormData ? 20_000 : 6_000;
        const combined = AbortSignal.any([signal, ports.timeout({ ms })]);
        let response;
        try {
            response = await ports.fetch(`https://api.telegram.org/bot${credential}/${method}`, {
                method: 'POST', redirect: 'error', signal: combined,
                ...(body instanceof FormData ? { body } : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
            });
        }
        catch {
            throw new TelegramError({ reason: 'unavailable' });
        }
        if (!response.ok)
            throw responseProblem({ status: response.status });
        const result = record({ value: await response.json().catch(() => undefined) });
        if (result?.['ok'] !== true)
            throw new TelegramError({ reason: 'invalid' });
        return result['result'];
    };
}
function bindInspect({ call }) {
    return async (input) => {
        const bot = record({ value: await call({ ...input, method: 'getMe' }) });
        const id = telegramId({ value: bot?.['id'] });
        const label = bot?.['username'];
        if (!id || bot?.['is_bot'] !== true || typeof label !== 'string' || !/^[a-z0-9_]{5,32}$/iu.test(label)) {
            throw new TelegramError({ reason: 'invalid' });
        }
        const webhook = record({ value: await call({ ...input, method: 'getWebhookInfo' }) });
        if (webhook?.['url'] !== '')
            throw new TelegramError({ reason: 'webhook' });
        return { id, label };
    };
}
function bindPoll({ call }) {
    return async ({ cursor, ...input }) => {
        const result = await call({ ...input, method: 'getUpdates',
            body: { offset: cursor === undefined ? undefined : cursor + 1, timeout: 8, limit: 50, allowed_updates: ['message'] } });
        if (!Array.isArray(result) || result.length > 50)
            throw new TelegramError({ reason: 'invalid' });
        const updates = new Map();
        for (const value of result) {
            const update = parseUpdate({ value });
            if (!update)
                throw new TelegramError({ reason: 'invalid' });
            if (cursor === undefined || update.cursor > cursor)
                updates.set(update.cursor, update);
        }
        return [...updates.values()].sort((a, b) => a.cursor - b.cursor);
    };
}
function sendFailure({ error }) {
    if (!(error instanceof TelegramError))
        return { kind: 'uncertain' };
    if (error.status === 429)
        return { kind: 'confirmed-no-effect' };
    if (error.reason === 'token' || error.reason === 'denied')
        return { kind: 'permanent-failure' };
    return { kind: 'uncertain' };
}
function bindSend({ call }) {
    return async ({ peer, text, requestReply, ...input }) => {
        try {
            const result = record({ value: await call({ ...input, method: 'sendMessage', body: {
                        chat_id: peer.chatId, text, protect_content: true,
                        reply_markup: requestReply ? { force_reply: true, input_field_placeholder: 'approve or reject' } : undefined,
                    } }) });
            const messageId = telegramId({ value: result?.['message_id'] });
            const chat = record({ value: result?.['chat'] });
            if (!messageId || telegramId({ value: chat?.['id'] }) !== peer.chatId)
                return { kind: 'uncertain' };
            return { kind: 'delivered', messageId };
        }
        catch (error) {
            return sendFailure({ error });
        }
    };
}
function bindAttach({ call }) {
    return async ({ peer, attachment, ...input }) => {
        const { name, mime, base64 } = attachment;
        if (!/^[^/\\\x00-\x1f]{1,120}$/u.test(name) || !['application/pdf', 'text/csv', 'image/png'].includes(mime) ||
            typeof base64 !== 'string' || !base64 || base64.length > 350000 || !/^[A-Za-z0-9+/]+={0,2}$/u.test(base64))
            return { kind: 'permanent-failure' };
        const body = new FormData();
        body.set('chat_id', peer.chatId);
        body.set('protect_content', 'true');
        const image = mime === 'image/png';
        body.set(image ? 'photo' : 'document', new Blob([Buffer.from(base64, 'base64')], { type: mime }), name);
        try {
            const result = record({ value: await call({ ...input, method: image ? 'sendPhoto' : 'sendDocument', body }) });
            const messageId = telegramId({ value: result?.['message_id'] });
            const chat = record({ value: result?.['chat'] });
            return messageId && telegramId({ value: chat?.['id'] }) === peer.chatId
                ? { kind: 'delivered', messageId } : { kind: 'uncertain' };
        }
        catch (error) {
            return sendFailure({ error });
        }
    };
}
export function createTelegramAdapter(ports) {
    const call = bindRequest(ports);
    return { inspect: bindInspect({ call }), poll: bindPoll({ call }), send: bindSend({ call }), attach: bindAttach({ call }), loadAudio: bindAudio({ call, ...ports }) };
}
