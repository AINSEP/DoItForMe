import assert from 'node:assert/strict';

export async function sheet({ prompt, cmd, id, caseId, reply }) {
  assert.ok(prompt.startsWith('On the Expenses tab'));
  const workbook = { id: id(23, 1), sheet: 'Expenses' };
  if (caseId.endsWith('-main')) await cmd('sheet.open', { id: workbook.id });
  const { revision } = await cmd('sheet.read_range', { ...workbook, range: 'B2:B5' });
  await cmd('sheet.set_range', { ...workbook, revision, range: 'B6', values: [[{ formula: '=SUM(B2:B5)' }]] });
  const { values } = await cmd('sheet.read_range', { ...workbook, range: 'B6' });
  const cell = values[0][0];
  assert.equal(typeof cell.value, 'number');
  return reply + ' Expenses B6: ' + cell.value;
}

export async function signing({ prompt, cmd, caseId, item }) {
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
    await cmd('pdf.finish_signing', { ...pdf, revision, includeCertificate: true }, caseId.endsWith('-cancel'));
  }
}

export async function inbox({ prompt, cmd, id, caseId }) {
  assert.ok(prompt.startsWith('Open the Needs you tab'));
  const proposal = { id: id(25, 1) };
  await cmd('navigation.open', { page: 'needs-you' });
  await cmd('actionItems.pending', proposal);
  await cmd('actionItems.inspect', { ...proposal, view: 'evidence' });
  await cmd('actionItems.readSource', { source: { kind: 'library', id: id(25, 3) } });
  await cmd('actionItems.decide', { ...proposal, approve: true }, caseId.endsWith('-decline'));
}

export async function reminder({ prompt, cmd, caseId, reply, first, iso, todoName }) {
  if (caseId.endsWith('-decline')) {
    assert.ok(prompt.startsWith('Do not schedule'));
    return reply + ' No reminder was created.';
  }
  if (prompt.startsWith('Remind me tomorrow')) {
    await cmd('schedule.create', { text: todoName, at: iso('09:00') });
    return;
  }
  assert.ok(prompt.startsWith('Open the'));
  const { id: schedule } = first("SELECT id FROM scheduler_schedules WHERE deleted=0 AND json_extract(input,'$.job.input.text')=?", todoName);
  await cmd('schedule.history', { id: schedule });
  const run = first('SELECT id,sequence FROM scheduler_runs WHERE schedule_id=?', schedule);
  await cmd('schedule.openRun', { cursor: run.sequence });
  // Retry the original delivery. Never click Retry for the assistant or substitute a fresh scheduler run.
  if (caseId.endsWith('-retry')) await cmd('schedule.retryDelivery', { id: run.id });
}
