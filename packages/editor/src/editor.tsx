import { useRef, useState } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import { TableKit } from '@tiptap/extension-table';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import { Markdown } from '@tiptap/markdown';
import StarterKit from '@tiptap/starter-kit';
import { libraryImage, type EditorImageSource } from './images.js';
import { FormattingToolbar, safeLink } from './toolbar.js';

export type RichTextEditorProps = {
  initialMarkdown: string;
  onChange(input: { markdown: string }): void;
  label?: string;
  imageSource?: EditorImageSource;
};

export function RichTextEditor({ initialMarkdown, onChange, label = 'Document content', imageSource }: RichTextEditorProps) {
  const [markdownMode, setMarkdownMode] = useState(false);
  const [markdown, setMarkdown] = useState(initialMarkdown);
  const source = useRef(imageSource);
  source.current = imageSource;
  const editor = useEditor({
    extensions: [
      StarterKit.configure({ link: { openOnClick: false, isAllowedUri: (href) => safeLink({ href }) } }),
      Markdown.configure({ markedOptions: { gfm: true } }),
      TableKit, TaskList, TaskItem.configure({ nested: true }),
      libraryImage({ resolve: async (input) => source.current?.resolve(input) }),
    ],
    content: initialMarkdown, contentType: 'markdown',
    immediatelyRender: false,
    editorProps: { attributes: { role: 'textbox', 'aria-label': label, 'aria-multiline': 'true' } },
    onUpdate: ({ editor: live }) => onChange({ markdown: live.getMarkdown() }),
  });
  const toggle = () => {
    if (!editor) return;
    if (markdownMode) editor.commands.setContent(markdown, { contentType: 'markdown', emitUpdate: false });
    else setMarkdown(editor.getMarkdown());
    setMarkdownMode(!markdownMode);
  };
  return <div className="difm-editor">
    <button type="button" disabled={!editor} aria-pressed={markdownMode} onClick={toggle}>Markdown source</button>
    {editor && !markdownMode && <FormattingToolbar editor={editor} images={imageSource?.images ?? []} />}
    <div hidden={markdownMode}><EditorContent editor={editor} /></div>
    {markdownMode && <textarea className="difm-editor-markdown" aria-label={`${label} (Markdown)`} value={markdown}
      onChange={(event) => { setMarkdown(event.target.value); onChange({ markdown: event.target.value }); }} />}
  </div>;
}
