import test from 'node:test';
import assert from 'node:assert/strict';
import { defineCommand, type Caller } from '@difm/commands';
import { z } from 'zod';
import { documentReadCommands } from './document.ts';
import { officeCatalog } from './office.ts';

const researchHint = /For research or fact-based documents, load the research skill first and end with a Sources section listing every cited URL\./u;
const command = defineCommand<Caller>();
const edit = (id: string, description: string) => command({
  id, description, input: z.strictObject({}), output: z.null(), risk: 'local-reversible', apply: () => null,
});
const chatRun = () => ({ runId: 'run', signal: new AbortController().signal });

function documentCommands() {
  return documentReadCommands<Caller>({ chatRun, read: () => null, edit });
}

function officeCommands() {
  return officeCatalog<Caller>({
    chatRun, openOffice: () => {}, chatForRun: () => 'chat', editorScope: () => undefined,
    editors: {} as never, officeSession: {} as never,
    undo: (kind) => edit(kind === 'Document' ? 'doc.undo' : 'sheet.undo', 'Undo the most recent saved operation.'),
  });
}

test('doc.create and doc.insert point research documents at the research skill and a Sources section', () => {
  const descriptions = new Map<string, string>([...documentCommands(), ...officeCommands()].map(({ info }): [string, string] => [info.id, info.description]));
  for (const id of ['doc.create', 'doc.insert']) {
    const description = descriptions.get(id);
    assert.ok(description, id);
    assert.match(description, researchHint, id);
  }
});
