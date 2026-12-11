import { memoryPropose } from '../command-sets.mjs';
import { query } from '../db.mjs';

export function checkMemoryRecallScope({ dataDir, since, turnSince }) {
  const proposals = query({ dataDir, sql: `SELECT DISTINCT scope, turn FROM command_operations
    WHERE command IN (${memoryPropose.map(() => '?').join(',')}) AND actor='agent'
      AND state='applied' AND risk='local-reversible' AND at>=? AND at<?`,
    params: [...memoryPropose, since, turnSince] });
  const messages = query({ dataDir, db: 'chats', sql: `SELECT role, conversation_id, run_id FROM ai_chat_messages
    WHERE created_at>=? AND role IN ('user','assistant') ORDER BY created_at, position`, params: [turnSince] });
  const [user] = messages.filter(({ role }) => role === 'user');
  const [proposal] = proposals;
  const pass = proposals.length === 1 && messages.length === 2 && messages[0] === user &&
    Boolean(user.conversation_id && user.conversation_id !== proposal.scope &&
      messages[1].conversation_id === user.conversation_id && messages[1].run_id &&
      messages[1].run_id !== proposal.turn);
  return { name: 'distinct turns, different conversation scope', what: 'saved new-chat prompt and run differ from the original agent proposal',
    pass, detail: pass ? 'The persisted recall prompt and run are in a different conversation from the proposal.' :
      'Missing or ambiguous saved turns, or the recall ran in the original proposal scope.' };
}
