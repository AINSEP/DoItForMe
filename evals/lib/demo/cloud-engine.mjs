// A scripted transport fixture. It always responds with the same disclosure, and
// runs only fixed demo commands against the isolated local app/MCP fixture.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { setTimeout as delay } from 'node:timers/promises';
import { query } from '../db.mjs';
import { catalogFixtureCheckpointFailure } from '../failure.mjs';

const args = process.argv.slice(2);
const dataDir = path.dirname(process.cwd());
const caseId = path.basename(path.dirname(dataDir)).replace(/-claude-1(?:-calendar-disabled)?$/u, '');
const id = (g, n) => g + '000000-0000-4000-8000-' + String(n).padStart(12, '0');
const iso = (h) => '2026-12-09T' + h + ':00-08:00';
const eventName = 'Demo bike fitting';
const todoName = 'Bring the demo adapter';
const reply = 'Scripted fixture actions only. This is not an AI result.';
const emit = (frame) => console.log(JSON.stringify(frame));
const q = (sql, ...params) => query({ dataDir, sql, params });
const first = (sql, ...params) => {
  const rows = q(sql, ...params);
  assert.equal(rows.length, 1, 'expected a single target from the isolated fixture');
  return rows[0];
};
const item = (name) => first('SELECT id FROM library_items WHERE name=?', name).id;
const office = (title) => first('SELECT id FROM office_items WHERE title=? AND trashed=0', title).id;
const task = (title) => first('SELECT id FROM tasks WHERE title=?', title).id;
const event = () => first('SELECT id, updated FROM difm_calendar_events WHERE title=? AND deleted=0', eventName);
const trace = (entry) => appendFileSync(path.join(dataDir, 'cloud-script.jsonl'), JSON.stringify(entry) + '\n', { mode: 0o600 });

async function mcp() {
  const argument = args[args.indexOf('--mcp-config') + 1];
  const config = JSON.parse(argument.startsWith('{') ? argument : readFileSync(argument, 'utf8'));
  const source = Object.values(config.mcpServers ?? {}).find(({ type }) => type === 'http');
  assert.ok(source, 'local desktop MCP configuration missing');
  const url = new URL(source.url);
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) && url.protocol === 'http:', 'loopback MCP only');
  const headers = { ...source.headers, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' };
  let index = 0;
  const rpc = async (method, params, notification = false) => {
    const response = await fetch(url, { method: 'POST', headers, signal: AbortSignal.timeout(120_000),
      body: JSON.stringify({ jsonrpc: '2.0', method, params, ...(!notification && { id: ++index }) }) });
    assert.ok(response.ok, 'MCP ' + method + ' HTTP ' + response.status);
    const session = response.headers.get('mcp-session-id');
    if (session) headers['Mcp-Session-Id'] = session;
    const raw = await response.text();
    if (!raw) return;
    const packet = JSON.parse(raw.split('\n').find((line) => line.startsWith('data: '))?.slice(6) ?? raw);
    if (packet.error) throw new Error(packet.error.message);
    return packet.result;
  };
  await rpc('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'difm-demo-cloud-fixture', version: '1' } });
  await rpc('notifications/initialized', {}, true);
  const tools = (await rpc('tools/list', {})).tools;
  const tool = async (suffix, input, expectedDenial = false) => {
    const name = tools.find((entry) => entry.name === suffix || entry.name.endsWith('__' + suffix))?.name;
    assert.ok(name, 'MCP fixture tool unavailable: ' + suffix);
    const result = await rpc('tools/call', { name, arguments: input });
    let value = result.structuredContent;
    if (value === undefined) {
      const raw = result.content?.find(({ type }) => type === 'text')?.text;
      try { value = JSON.parse(raw); } catch (error) { if (!(error instanceof SyntaxError)) throw error; value = raw; }
    }
    trace({ tool: suffix, input, isError: result.isError === true, value });
    if (result.isError && !(expectedDenial && /(?:declin|reject|cancel|denied|not approved)/iu.test(JSON.stringify(value)))) {
      throw new Error('Scripted ' + suffix + ' failed: ' + JSON.stringify(value)?.slice(0, 900));
    }
    return value;
  };
  const invoke = async (command, input = {}, expectedDenial) => {
    const receipt = await tool('invoke', { command, input }, expectedDenial);
    if (receipt?.status === 'completed') return receipt.output;
    if (expectedDenial && /(?:declin|reject|cancel|denied|not approved)/iu.test(JSON.stringify(receipt))) return receipt;
    throw new Error('Scripted command ' + command + ' did not complete: ' + JSON.stringify(receipt)?.slice(0, 900));
  };
  return { tool, invoke };
}

async function turn(prompt, { tool, invoke: cmd }) {
  const title = 'Demo handoff';
  if (caseId.includes('-calendar-')) {
    if (prompt.startsWith('Add a local')) {
      assert.ok(Array.isArray((await cmd('calendar.today')).rows), 'missing bundled Calendar today rows');
      await tool('search_commands', { query: 'create a local calendar event' });
      await cmd('calendar.create', { title: eventName, start: iso('13:00'), end: iso('14:00'), timeZone: 'America/Los_Angeles' });
    } else if (prompt.startsWith('Open tomorrow')) {
      await cmd('calendar.open', { id: 'event:' + event().id, date: '2026-12-09' });
    } else if (prompt.startsWith('Move Demo')) {
      const { id, updated } = event();
      await cmd('calendar.update', { eventId: id, etag: String(updated), start: iso('16:00'), end: iso('17:00'), location: 'North office' });
    } else if (prompt.startsWith('Remove Demo')) {
      const { id, updated } = event();
      await cmd('calendar.delete', { eventId: id, etag: String(updated) });
    } else throw new Error('Unexpected Calendar fixture input');
    return;
  }
  if (caseId.includes('-docs-')) {
    if (prompt.startsWith('Create a document')) {
      await cmd('doc.create', { title, markdown: '## Plan\nPack a spare adapter.\n\n## Next steps\nCheck the case at the east gate.' });
    } else if (prompt.startsWith('Open Demo handoff')) {
      await cmd('doc.open', { id: office(title) });
    } else if (prompt.startsWith('Export the accepted')) {
      if (caseId.endsWith('-decline')) {
        await cmd('doc.read', { id: office(title) });
      } else {
        await cmd('doc.export', { id: office(title), formats: ['pdf', 'docx'] });
        await cmd('pdf.open', { id: item(title + '.pdf') });
      }
    } else assert.ok(prompt.startsWith('Do not accept'));
    return;
  }
  if (caseId.includes('-slides-')) {
    const deck = id(22, 1);
    if (prompt.startsWith('In Demo briefing')) {
      await tool('search_commands', { query: 'reorder slides and export deck' });
      await cmd('deck.move_slide', { id: deck, revision: 1, slideId: id(22, 12), direction: 'up' });
      await cmd('deck.export', { id: deck, revision: 2, format: 'pptx' });
    } else {
      assert.ok(prompt.startsWith('Open Demo briefing'));
      await cmd('deck.open', { id: deck });
    }
    return;
  }
  if (caseId.includes('-sheet-')) {
    assert.ok(prompt.startsWith('On the Expenses tab'));
    const workbook = { id: id(23, 1), sheet: 'Expenses' };
    if (caseId.endsWith('-main')) await cmd('sheet.open', { id: workbook.id });
    const { revision } = await cmd('sheet.read_range', { ...workbook, range: 'B2:B5' });
    await cmd('sheet.set_range', { ...workbook, revision, range: 'B6', values: [[{ formula: '=SUM(B2:B5)' }]] });
    await cmd('sheet.read_range', { ...workbook, range: 'B6' });
    return;
  }
  if (caseId.includes('-signing-')) {
    const pdf = { id: item('Demo sample lease.pdf') };
    if (prompt.startsWith('Open Demo sample')) await cmd('pdf.open', pdf);
    else if (prompt.startsWith('On the open sample')) {
      await cmd('pdf.find_text', { ...pdf, query: 'Authorized signature', pages: [3] });
      const { revision } = await cmd('pdf.signing_state', pdf);
      await cmd('pdf.add_field', { ...pdf, revision, field: { page: 3, kind: 'signature', signer: '', required: true, x: .20, y: .17, width: .30, height: .048 } });
      await cmd('pdf.start_signing', pdf);
    } else {
      assert.ok(prompt.startsWith('Finish signing this sample'));
      const { revision } = await cmd('pdf.signing_state', pdf);
      await cmd('pdf.finish_signing', { ...pdf, revision }, caseId.endsWith('-cancel'));
    }
    return;
  }
  if (caseId.includes('-inbox-')) {
    assert.ok(prompt.startsWith('Open my Work Inbox'));
    const proposal = { id: id(25, 1) };
    await cmd('navigation.open', { page: 'work-inbox' });
    await cmd('actionItems.pending', proposal);
    await cmd('actionItems.inspect', { ...proposal, view: 'evidence' });
    await cmd('actionItems.readSource', { source: { kind: 'library', id: id(25, 3) } });
    await cmd('actionItems.decide', { ...proposal, approve: true }, caseId.endsWith('-decline'));
    return;
  }
  if (caseId.includes('-todo-')) {
    if (prompt.startsWith('Create a high-priority')) {
      await cmd('task.create', { typeId: 'to-do', title: todoName, fields: { priority: 'high', 'due-date': '2026-12-09' } });
    } else if (prompt.startsWith('Mark Bring')) {
      await cmd('task.update', { id: task(todoName), status: 'done' });
    } else {
      assert.ok(prompt.startsWith('Open Bring'));
      await cmd('task.open', { id: task(todoName) });
    }
    return;
  }
  if (caseId.includes('-files-')) {
    const key = 'library:' + id(26, 1);
    const folderId = id(26, 4);
    if (prompt.startsWith('Find Dry Store')) {
      await cmd('files.search', { query: 'Dry Store handoff.txt' });
      await cmd('files.move', { keys: [key], fromFolderId: id(26, 3), folderId });
      await cmd('files.rename', { key, name: 'Demo handoff.txt' });
    } else {
      assert.ok(prompt.startsWith('Open Demo handoff.txt'));
      await cmd('files.open', { key, folderId, target: 'viewer' });
    }
    return;
  }
  if (caseId.includes('-stickies-')) {
    const text = 'Demo follow-up';
    if (prompt.startsWith('Create a yellow')) {
      const note = await cmd('stickies.create', { text, color: 'yellow' });
      const { desktopAvailable } = await cmd('stickies.list', { id: note.id });
      try { await cmd('stickies.pin', { id: note.id }); }
      catch (error) {
        if (desktopAvailable !== false) throw error;
        trace({ error: catalogFixtureCheckpointFailure('native Sticky pin in browser host', error) });
      }
      await cmd('stickies.to_todo', { id: note.id });
    } else {
      assert.ok(prompt.startsWith('Open the Demo follow-up'));
      await cmd('task.open', { id: task(text) });
    }
    return;
  }
  if (caseId.includes('-reminder-')) {
    if (prompt.startsWith('Remind me tomorrow')) {
      await cmd('schedule.create', { text: todoName, at: iso('09:00') }, caseId.endsWith('-decline'));
    } else {
      assert.ok(prompt.startsWith('Open the'));
      const { id: schedule } = first('SELECT id FROM scheduler_schedules WHERE name=?', todoName);
      await cmd('schedule.history', { id: schedule });
      const { sequence: cursor } = first('SELECT sequence FROM scheduler_runs WHERE schedule_id=?', schedule);
      await cmd('schedule.openRun', { cursor });
      if (caseId.endsWith('-retry')) {
        // Observe the actual advertised human-only boundary. Do not click Retry
        // on behalf of the assistant or substitute a fresh scheduler run.
        await tool('describe_command', { command: 'schedule.retryDelivery' });
      }
    }
    return;
  }
  if (caseId.includes('-memory-')) {
    if (prompt.startsWith('Remember for future')) {
      await cmd('memory.propose', { kind: 'preference', text: 'I prefer demo checklists in three bullets.' });
    } else if (prompt.startsWith('Use my saved')) {
      await cmd('memory.search', { query: 'demo checklist three bullets' });
      return caseId.endsWith('-accept') ? reply + '\n\n- Pack an adapter.\n- Carry a spare.\n- Check the bag.' : reply;
    } else {
      assert.ok(prompt.startsWith('Save the packing list'));
      const doc = await cmd('doc.create', { title: 'Demo packing proof', markdown: '- Pack an adapter.\n- Carry a spare.\n- Check the bag.' });
      await cmd('doc.open', { id: doc.id });
    }
    return;
  }
  if (caseId.includes('-plate-')) {
    if (prompt.startsWith('Open my Dashboard')) await cmd('dashboard.open');
    else {
      assert.ok(prompt.startsWith("What's on my plate"));
      const dashboard = await cmd('dashboard.get');
      if (JSON.stringify(dashboard).includes('Moonpool gate handoff')) {
        await cmd('calendar.today');
        await cmd('task.list');
        const doc = await cmd('doc.create', { title: 'Today at Moonpool', markdown: '- 9 AM: Moonpool desk opening.\n- 3 PM: Moonpool gate handoff.\n- Confirm accessible entry for Moonpool pilot.' });
        await cmd('doc.open', { id: doc.id });
      }
    }
    return;
  }
  if (caseId.includes('-chrome-')) {
    if (prompt.startsWith('Check whether AINSEP')) await cmd('browser.ainsep_status');
    else {
      assert.ok(prompt.startsWith('Use AINSEP to read'));
      const lookup = await tool('search_tools', { query: 'browser_request_tab browser_list_tabs browser_snapshot browser_extract AINSEP', limit: 12 });
      const locate = (suffix) => {
        const matches = new Set(JSON.stringify(lookup).match(/[\w.-]+/gu).filter((word) => word.endsWith(suffix)));
        return [...matches].find((word) => word !== suffix) ?? suffix;
      };
      const external = async (suffix, args = {}) => {
        const name = locate(suffix);
        try { return await tool(name, args); }
        catch (error) {
          if (!String(error).includes('MCP fixture tool unavailable')) throw error;
          return await tool('execute_delegated_tool', { toolId: name, input: args });
        }
      };
      const waiting = await external('browser_request_tab');
      assert.match(JSON.stringify(waiting), /waiting_for_user/u);
      if (caseId.endsWith('-cancel')) return;
      const journal = path.join(path.dirname(dataDir), 'ainsep-audit.jsonl');
      for (let i = 0; i < 100; i++) {
        if (existsSync(journal) && readFileSync(journal, 'utf8').includes('"operation":"user.share"')) break;
        await delay(150);
      }
      const { tabs } = await external('browser_list_tabs');
      assert.equal(tabs.length, 1);
      assert.equal(new URL(tabs[0].url).pathname, '/share');
      const { tabId } = tabs[0];
      await external('browser_snapshot', { tabId });
      await external('browser_extract', { tabId, fields: [{ name: 'title', kind: 'title' }, ...['Blue Lantern', '09:30', 'Copper Finch', '13:15'].map((match, index) => ({ name: 'cell' + index, kind: 'text', match }))] });
    }
    return;
  }
  throw new Error('Unmapped disposable demo fixture');
}

if (args.includes('--version')) {
  console.log('2.1.200 (Claude Code)');
} else if (args.includes('--help')) {
  console.log('  --no-chrome  --chrome  --mcp-config  --strict-mcp-config  --append-system-prompt  --system-prompt  --no-session-persistence');
} else if (args[0] === 'auth' || args[0] === 'login') {
  console.log('{"loggedIn":true}');
} else if (args.includes('--no-session-persistence')) {
  emit({ type: 'control_response', response: { subtype: 'success', response: { models: [{ value: 'cloud-demo-fixture' }] } } });
} else if (args.includes('--output-format')) {
  assert.ok(args.includes('--no-chrome') && args.includes('--strict-mcp-config') && args.includes('--mcp-config') && !args.includes('--chrome'), 'the fixture requires isolated MCP and no Chrome integration');
  assert.match(caseId ?? '', /^demo-script-[a-z-]+$/u);
  assert.match(dataDir ?? '', /\/difm-evals\/run-[^/]+\/cases\/demo-script-[^/]+\/data$/u);
  const session = args.includes('--resume') ? args[args.indexOf('--resume') + 1] : randomUUID();
  for await (const line of createInterface({ input: process.stdin })) {
    const frame = JSON.parse(line);
    if (frame.type !== 'user') continue;
    emit({ type: 'system', subtype: 'init', session_id: session });
    let text = reply;
    let error;
    try {
      const [{ content }] = query({ dataDir, db: 'chats', sql: "SELECT content FROM ai_chat_messages WHERE role='user' ORDER BY created_at DESC, position DESC LIMIT 1" });
      assert.ok(typeof content === 'string' && content.length > 0);
      text = await turn(content, await mcp()) ?? reply;
    } catch (cause) {
      error = cause.message;
      text = reply + ' Fixture error: ' + error;
      trace({ error });
    }
    emit({ type: 'assistant', session_id: session, message: { id: randomUUID(), role: 'assistant', content: [{ type: 'text', text }], model: 'cloud-demo-fixture' } });
    emit({ type: 'result', subtype: error ? 'error_during_execution' : 'success', is_error: Boolean(error), session_id: session, result: text,
      usage: { input_tokens: 1, output_tokens: 1 }, stop_reason: 'end_turn' });
    break;
  }
} else {
  process.exitCode = 2;
}
