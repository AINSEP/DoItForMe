import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ApprovalProposal } from '@difm/contracts';
import { approvalKey, chatApprovalGrants } from './chat-approval-grants.js';

const signal = new AbortController().signal;
const proposal = (input: unknown): ApprovalProposal => ({ descriptor: { id: 'tasks.update' }, input, signal });
const key = approvalKey('tasks.update', { id: 'task-1' });

test('a denied action is asked again next time instead of becoming a standing grant', () => {
  const grants = chatApprovalGrants();
  grants.record('chat', [[key, false]]);
  assert.equal(grants.decision('chat', proposal({ id: 'task-1' })), undefined);
});

test('an approved action stays granted in the same chat only', () => {
  const grants = chatApprovalGrants();
  grants.record('chat', [[key, true]]);
  assert.equal(grants.decision('chat', proposal({ id: 'task-1' })), true);
  assert.equal(grants.decision('other-chat', proposal({ id: 'task-1' })), undefined);
});

test('a later denial removes the earlier grant', () => {
  const grants = chatApprovalGrants();
  grants.record('chat', [[key, true]]);
  grants.record('chat', [[key, false]]);
  assert.equal(grants.decision('chat', proposal({ id: 'task-1' })), undefined);
});
