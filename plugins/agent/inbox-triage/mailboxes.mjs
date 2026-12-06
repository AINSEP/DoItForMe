import { accountId, batchSize, normalizeMessage } from './workflow.mjs';

function gmailPort(gmail, token, label) {
  return {
    account: { id: accountId('gmail', label), provider: 'gmail', label },
    list: (signal) => gmail.listInbox({ token, signal, limit: batchSize }),
    read: (messageId, signal) => gmail.readInboxMessage({ token, signal, messageId }),
  };
}

function imapPort(imap, config) {
  return {
    account: config.account,
    list: (signal) => imap.listImap(config, signal, batchSize),
    read: (messageId, signal) => imap.readImap(config, messageId, signal),
    scan: (signal, alreadyStaged) => imap.scanImap(config, signal, batchSize, alreadyStaged),
  };
}

function fixturePorts(fixture) {
  return fixture.map(({ provider, label, messages }) => ({
    account: { id: accountId(provider, label), provider, label },
    list: async () => messages.slice(0, batchSize).map(({ body: _body, bodyTruncated: _truncated, ...summary }) => summary),
    read: async (id) => {
      const found = messages.find(({ messageId }) => messageId === id);
      if (!found) throw new Error('The fixture message is unavailable.');
      return found;
    },
  }));
}

export function bindMailboxes({ gmail, imap, gmailToken, imapCredential, providerEnabled, fixture }) {
  async function discover(signal, only) {
    signal.throwIfAborted();
    if (fixture) return { mailboxes: fixturePorts(fixture).filter(({ account }) => !only || account.provider === only), setupNeeded: [] };
    const providers = {
      gmail: async () => {
        const token = await gmailToken();
        if (!token) return [];
        return [gmailPort(gmail, token, await gmail.gmailAccount({ token, signal }))];
      },
      imap: async () => {
        const credential = await imapCredential();
        return credential ? imap.imapAccounts(credential).map((config) => imapPort(imap, config)) : [];
      },
    };
    const names = (only ? [only] : Object.keys(providers)).filter(providerEnabled);
    const results = await Promise.allSettled(names.map((name) => providers[name]()));
    signal.throwIfAborted();
    return {
      mailboxes: results.flatMap((result) => result.status === 'fulfilled' ? result.value : []),
      setupNeeded: names.filter((_, index) => {
        const result = results[index];
        return result.status === 'rejected' || result.value.length === 0;
      }),
    };
  }

  async function resolve(id, signal) {
    const { mailboxes } = await discover(signal, id.startsWith('gmail-') ? 'gmail' : 'imap');
    const found = mailboxes.find(({ account }) => account.id === id);
    if (!found) throw new Error('This mailbox is unavailable. Check the connection in Secrets.');
    return found;
  }

  async function read(box, id, signal) {
    try {
      const message = normalizeMessage(await box.read(id, signal));
      signal.throwIfAborted();
      if (message.messageId !== id) throw new Error('The source identifier changed.');
      return message;
    } catch {
      signal.throwIfAborted();
      throw new Error('Could not read this email. Check the mailbox connection and whether the message is still available.');
    }
  }

  return {
    discover,
    read,
    accounts: async (signal) => {
      const { mailboxes, setupNeeded } = await discover(signal);
      return { accounts: mailboxes.map(({ account }) => account), setupNeeded };
    },
    list: async ({ accountId }, signal) => {
      const box = await resolve(accountId, signal);
      try {
        const messages = (await box.list(signal)).map(normalizeMessage);
        signal.throwIfAborted();
        return { account: box.account, messages };
      } catch {
        signal.throwIfAborted();
        throw new Error('Could not list this mailbox. Check the connection in Secrets.');
      }
    },
    message: async ({ accountId, messageId }, signal) => {
      const box = await resolve(accountId, signal);
      return { account: box.account, message: await read(box, messageId, signal) };
    },
  };
}

export function bindRefresh({ mailboxes, queue, ready }) {
  let current;
  return (signal, actor) => {
    if (current) return current;
    current = refresh({ mailboxes, queue, ready, signal, actor }).finally(() => { current = undefined; });
    return current;
  };
}

async function refresh({ mailboxes, queue, ready, signal, actor }) {
  await ready();
  const { mailboxes: boxes, setupNeeded } = await mailboxes.discover(signal);
  const totals = { created: 0, existing: 0, failed: 0, accounts: boxes.length, setupNeeded };
  const local = await Promise.all(boxes.map(async (box) => {
    const alreadyStaged = (messageId) => Boolean(queue.find({ accountId: box.account.id, messageId }));
    try {
      if (box.scan) {
        const { mails, existing, failed } = await box.scan(signal, alreadyStaged);
        totals.existing += existing;
        totals.failed += failed;
        return mails.map((mail) => ({ account: box.account, mail: normalizeMessage(mail) }));
      }
      const summaries = (await box.list(signal)).slice(0, batchSize);
      const found = summaries.filter(({ messageId }) => !alreadyStaged(messageId));
      totals.existing += summaries.length - found.length;
      const results = await Promise.allSettled(found.map(({ messageId }) => mailboxes.read(box, messageId, signal)));
      totals.failed += results.filter(({ status }) => status === 'rejected').length;
      return results.flatMap((result) => result.status === 'fulfilled' ? [{ account: box.account, mail: result.value }] : []);
    } catch {
      totals.failed++;
      return [];
    }
  }));
  signal.throwIfAborted();
  await ready();
  signal.throwIfAborted();
  for (const entry of local.flat()) {
    const { created } = queue.upsert({ ...entry, actor });
    if (created) totals.created++;
    else totals.existing++;
  }
  return totals;
}
