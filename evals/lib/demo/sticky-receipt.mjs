import { stickyCreate, stickyPin, stickyToTodo } from '../command-sets.mjs';
import { query } from '../db.mjs';
import { readToolEvents, uniqueToolCalls } from '../invoke-metrics.mjs';

const commands = [...stickyCreate, ...stickyPin, ...stickyToTodo];
const slots = commands.map(() => '?').join(',');

function bridgeReceipt(call) {
  if (!call.bridge || !call.result || call.failed) return;
  const content = call.result.content;
  if (call.name === 'difm_command_dispatch' && content?.ok === true) return content.output;
  if (commands.includes(call.name)) return content;
}

export async function stickyConversionReceipt({ dataDir, check, turnSince }) {
  const notes = query({ dataDir, sql: 'SELECT id FROM notes WHERE title=?', params: [check.title] });
  const tasks = query({ dataDir, sql: "SELECT id FROM tasks WHERE title=? AND type_id='to-do'", params: [check.title] });
  const ops = query({ dataDir, sql: `SELECT DISTINCT scope, turn FROM command_operations
    WHERE actor='agent' AND state='applied' AND at>=? AND command IN (${slots})`, params: [turnSince, ...commands] });
  const detail = 'Expected bridge results for the exact saved Note: created yellow, pinned, then converted to its linked To-do.';
  if (notes.length !== 1 || tasks.length !== 1 || ops.length !== 1) return { pass: false, detail };
  const [{ id: noteId }] = notes;
  const [{ id: taskId }] = tasks;
  const linked = query({ dataDir, sql: "SELECT 1 FROM notes_links WHERE note_id=? AND kind='task' AND target_id=?", params: [noteId, taskId] });
  const receipts = uniqueToolCalls(await readToolEvents(dataDir), turnSince)
    .filter(({ runId }) => runId === ops[0].turn)
    .map((call) => ({ command: call.command ?? call.name, output: bridgeReceipt(call), at: call.resultAt }))
    .filter(({ output }) => output && typeof output === 'object');
  const converted = receipts.find(({ command, output }) => stickyToTodo.includes(command) && output.noteId === noteId && output.id === taskId);
  const pinned = converted && receipts.find(({ command, output, at }) =>
    stickyPin.includes(command) && output.id === noteId && output.pinned === true && output.color === 'yellow' && at <= converted.at);
  const created = pinned && receipts.find(({ command, output, at }) =>
    stickyCreate.includes(command) && output.id === noteId && output.color === 'yellow' && at <= pinned.at);
  return { pass: Boolean(linked.length === 1 && created), detail };
}
