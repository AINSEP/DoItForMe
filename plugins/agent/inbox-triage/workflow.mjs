import { createHash } from 'node:crypto';

export const batchSize = 8;
export const cardType = 'email-triage';
const draftKind = 'Reply draft';
const ranks = { urgent: 0, 'follow-up': 1, normal: 2, low: 3 };

function clean(value, limit) {
  return value.replace(/\r\n?/gu, '\n').replace(/[\p{Cf}\x00-\x08\x0b-\x1f\x7f]/gu, '').trim().slice(0, limit);
}

export function normalizeMessage(message) {
  const subject = clean(message.subject, 240).replace(/\s+/gu, ' ');
  const from = clean(message.from, 300).replace(/\s+/gu, ' ');
  return { ...message, subject, from, ...('body' in message ? { body: clean(message.body, 2400) } : {}) };
}

export function accountId(provider, name) {
  return provider + '-' + createHash('sha256').update(name).digest('hex');
}

export function defaultTriage(message) {
  if (message.newsletter || /\b(newsletter|digest)\b/iu.test(message.subject)) {
    return { priority: 'low', draft: '', proposals: [] };
  }
  const lead = `${message.subject}\n${message.body.slice(0, 600)}`;
  const urgent = /\b(urgent|asap|by (?:noon|today|eod)|due today|deadline today|urgente|vence hoy)\b/iu.test(lead);
  const followUp = /\b(follow[ -]?up|following up|checking in|circling back|recordatorio|seguimiento)\b/iu.test(lead);
  const requested = urgent || followUp || /\b(please|could you|can you|por favor|podrías)\b/iu.test(lead);
  const subject = message.subject.replace(/^(?:(?:re|fwd?|urgent)\s*:\s*)+/iu, '');
  const topic = (followUp ? subject.replace(/^follow[ -]?up(?: on)?\s+/iu, '') : subject).slice(0, 95) || 'email';
  return {
    priority: urgent ? 'urgent' : followUp ? 'follow-up' : 'normal',
    draft: requested ? 'Thanks for reaching out. I’ll review your request and get back to you.' : '',
    proposals: requested ? [{ kind: followUp ? 'follow-up' : 'to-do', title: followUp ? `Follow up on ${topic}` : `Reply to “${topic}”` }] : [],
  };
}

export function bindQueue({ db, tasks }) {
  db.exec(`CREATE TABLE IF NOT EXISTS inbox_triage_sources (
    account_id TEXT NOT NULL, message_id TEXT NOT NULL, task_id TEXT NOT NULL UNIQUE REFERENCES tasks(id) ON DELETE CASCADE,
    source TEXT NOT NULL CHECK (json_valid(source)),
    priority TEXT NOT NULL CHECK (priority IN ('urgent','follow-up','normal','low')),
    proposals TEXT NOT NULL CHECK (json_valid(proposals)), revision INTEGER NOT NULL DEFAULT 1,
    PRIMARY KEY (account_id, message_id)
  ) STRICT`);
  const bySource = db.prepare('SELECT task_id FROM inbox_triage_sources WHERE account_id = ? AND message_id = ?');
  const byTask = db.prepare('SELECT * FROM inbox_triage_sources WHERE task_id = ?');
  const insert = db.prepare(`INSERT INTO inbox_triage_sources (account_id, message_id, task_id, source, priority, proposals)
    VALUES (?, ?, ?, ?, ?, ?)`);
  const updateRow = db.prepare('UPDATE inbox_triage_sources SET priority = ?, proposals = ?, revision = revision + 1 WHERE task_id = ? AND revision = ?');

  const find = ({ accountId, messageId }) => bySource.get(accountId, messageId)?.task_id;

  function cardFor(task, row) {
    return { id: task.id, title: task.title, status: task.status, priority: row.priority, revision: row.revision,
      source: JSON.parse(row.source), proposals: JSON.parse(row.proposals) };
  }

  function get({ id }) {
    const { task, artifacts } = tasks.detail({ id });
    const row = byTask.get(id);
    if (!row) throw new Error('This email review is unavailable.');
    const artifact = artifacts.find(({ kind }) => kind === draftKind);
    return { ...cardFor(task, row), draft: artifact?.content ?? '' };
  }

  function list({ state = 'pending', offset = 0, limit = 30 }) {
    const cards = tasks.list({ typeId: cardType }).flatMap((task) => {
      const row = byTask.get(task.id);
      if (!row || (state === 'pending' && task.status !== 'waiting-on-you') ||
          (state === 'reviewed' && !['done', 'skipped'].includes(task.status))) return [];
      return [cardFor(task, row)];
    }).sort((a, b) => ranks[a.priority] - ranks[b.priority] ||
      b.source.receivedAt.localeCompare(a.source.receivedAt) || a.id.localeCompare(b.id));
    return { cards: cards.slice(offset, offset + limit), nextOffset: offset + limit < cards.length ? offset + limit : null };
  }

  function upsert({ account, mail, changes, actor }) {
    const { body: _body, bodyTruncated: _truncated, ...summary } = mail;
    return tasks.transaction(() => {
      const id = find({ accountId: account.id, messageId: mail.messageId });
      if (id) return { id, created: false };
      const sourceUrl = account.provider === 'gmail'
        ? `https://mail.google.com/mail/u/?authuser=${encodeURIComponent(account.label)}#all/${encodeURIComponent(mail.messageId)}` : null;
      const task = tasks.create({ input: { typeId: cardType, title: mail.subject.slice(0, 120) || '(No subject)',
        status: 'waiting-on-you', sourceUrl }, actor });
      const source = { ...summary, account, url: sourceUrl };
      const { priority, draft, proposals } = { ...defaultTriage(mail), ...changes };
      insert.run(account.id, mail.messageId, task.id, JSON.stringify(source), priority, JSON.stringify(proposals));
      if (draft) tasks.draft({ input: { id: task.id, kind: draftKind, content: draft } });
      return { id: task.id, created: true };
    });
  }

  function pending({ id, revision }) {
    const card = get({ id });
    if (card.status !== 'waiting-on-you' || card.revision !== revision) {
      throw new Error('This email review changed. Reopen the current card.');
    }
    return card;
  }

  function update({ id, revision, priority, draft, proposals }, actor) {
    return tasks.transaction(() => {
      const card = pending({ id, revision });
      const nextPriority = priority ?? card.priority;
      const nextProposals = proposals ?? card.proposals;
      if (draft !== undefined && draft !== card.draft) {
        const artifact = tasks.detail({ id }).artifacts.find(({ kind }) => kind === draftKind);
        if (artifact) tasks.editDraft({ id: artifact.id, expected: artifact.content, content: draft, actor });
        else if (draft) tasks.draft({ input: { id, kind: draftKind, content: draft } });
      }
      updateRow.run(nextPriority, JSON.stringify(nextProposals), id, revision);
      return get({ id });
    });
  }

  function review({ id, revision, decision, accept }, actor) {
    return tasks.transaction(() => {
      const card = pending({ id, revision });
      const approved = decision === 'approve';
      let selected = [];
      if (approved) {
        const indexes = accept ?? card.proposals.map((_, index) => index);
        selected = [...new Set(indexes)].map((index) => {
          const proposal = card.proposals[index];
          if (!proposal) throw new Error('A selected follow-up is unavailable.');
          return proposal;
        });
      }
      const todos = selected.map(({ title, dueDate }) => tasks.create({
        actor: 'user', input: { typeId: 'to-do', title, ...(dueDate ? { fields: { 'due-date': dueDate } } : {}) },
      }).id);
      const artifact = tasks.detail({ id }).artifacts.find(({ kind, state }) => kind === draftKind && state === 'draft');
      if (approved && artifact?.content) tasks.approve({ id: artifact.id });
      tasks.update({ input: { id, status: approved ? 'done' : 'skipped',
        ...(approved ? {} : { reason: 'Dismissed during email review.' }) }, actor: 'user' });
      updateRow.run(card.priority, JSON.stringify(card.proposals), id, revision);
      return { card: get({ id }), todos };
    });
  }

  return { find, get, list, upsert, update, review };
}
