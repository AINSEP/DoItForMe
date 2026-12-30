import type { ComponentProps } from 'react';
import { RichTextEditor } from '@jini-ai/canvas/document-editor';
import '@jini-ai/canvas/document-editor/style.css';
import type { NotesUi } from '@jini-ai/office/notes/react';

/** The app's images come from the Library, so Jini's two generic image texts name it. */
const libraryTexts: Record<string, string> = {
  'Insert image': 'Insert Library image', '{label} is unavailable.': '{label} is unavailable in the Library.',
};

export function NoteTextEditor({ translate, ...props }: ComponentProps<NotesUi['RichTextEditor']>) {
  return <RichTextEditor {...props} translate={(key, vars) => translate(libraryTexts[key] ?? key, vars)} />;
}
