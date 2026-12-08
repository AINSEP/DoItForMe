import { useT } from '@jini-ai/ui';
import { ChatReferencePicker as Picker, type ReferenceUi } from '@difm/chat/react';
import { libraryReference, type ChatReference } from '@difm/contracts';
import { invoke, readBridge } from '../bridge.ts';
import { notesError } from '../shared/notes.ts';
import { DialogForm, WorkspaceDialog } from '../shared/WorkspaceDialog.tsx';

async function findReferences(query: string): Promise<ChatReference[]> {
  const bridge = readBridge({ win: window });
  const [files, notes] = await Promise.all([
    bridge?.library?.request({ type: 'list', filter: { query, limit: 40 } }),
    bridge?.notes?.search({ query }),
  ]);
  return [
    ...(files?.items.map((item) => ({ reference: libraryReference(item), name: item.name, kind: item.kind })) ?? []),
    ...(notes?.notes.map(({ id, title }) => ({ reference: `NOTE:${id}`, name: title, kind: 'note' })) ?? []),
  ];
}

const ui: ReferenceUi = { useT, find: findReferences, save: (input) => invoke('chat.saveReferences', input),
  error: notesError, DialogForm, WorkspaceDialog };
export function ChatReferencePicker(props: Omit<Parameters<typeof Picker>[0], 'ui'>) {
  return <Picker {...props} ui={ui} />;
}
