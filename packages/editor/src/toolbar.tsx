import { useId, useState } from 'react';
import { useEditorState, type Editor } from '@tiptap/react';
import { imageReference, type EditorImage } from './images.js';

const formats = [
  { name: 'Bold', mark: 'bold' }, { name: 'Italic', mark: 'italic' }, { name: 'Strike', mark: 'strike' },
  { name: 'Inline code', mark: 'code' },
] as const;
const blocks = [
  { name: 'Bullets', node: 'bulletList' }, { name: 'Numbered list', node: 'orderedList' },
  { name: 'Checklist', node: 'taskList' }, { name: 'Quote', node: 'blockquote' }, { name: 'Code block', node: 'codeBlock' },
] as const;

export function safeLink({ href }: { href: string }) {
  try { return ['https:', 'http:', 'mailto:'].includes(new URL(href).protocol); }
  catch { return false; }
}

function LinkControl({ editor }: { editor: Editor }) {
  const label = useId();
  const [open, setOpen] = useState(false);
  const [href, setHref] = useState('');
  const [error, setError] = useState(false);
  const toggle = () => {
    setHref(String(editor.getAttributes('link')['href'] ?? ''));
    setError(false);
    setOpen(!open);
  };
  const apply = () => {
    const value = href.trim();
    if (value && !safeLink({ href: value })) return setError(true);
    const chain = editor.chain().focus().extendMarkRange('link');
    if (value) chain.setLink({ href: value }).run();
    else chain.unsetLink().run();
    setOpen(false);
  };
  return <>
    <button type="button" aria-expanded={open} onClick={toggle}>Link</button>
    {open && <div className="difm-editor-link">
      <label htmlFor={label}>Link URL</label><input id={label} value={href} onChange={(event) => setHref(event.target.value)} />
      <button type="button" onClick={apply}>{href.trim() ? 'Apply link' : 'Remove link'}</button>
      {error && <span role="alert">Enter an HTTPS, HTTP, or mailto URL.</span>}
    </div>}
  </>;
}

function ImageControl({ editor, images }: { editor: Editor; images: readonly EditorImage[] }) {
  if (!images.length) return null;
  return <select value="" aria-label="Insert Library image" onChange={(event) => {
    const image = images.find(({ id }) => id === event.target.value);
    if (image) editor.chain().focus().setImage({ src: imageReference(image), alt: image.label }).run();
  }}>
    <option value="">Insert Library image</option>
    {images.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
  </select>;
}

function TableControls({ editor, active }: { editor: Editor; active: boolean }) {
  return active ? <>
    <button type="button" onClick={() => editor.chain().focus().addRowAfter().run()}>Add row</button>
    <button type="button" onClick={() => editor.chain().focus().addColumnAfter().run()}>Add column</button>
    <button type="button" onClick={() => editor.chain().focus().deleteTable().run()}>Delete table</button>
  </> : <button type="button" onClick={() => editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}>Table</button>;
}

export function FormattingToolbar({ editor, images }: { editor: Editor; images: readonly EditorImage[] }) {
  const state = useEditorState({ editor, selector: ({ editor: current }) => ({
    heading: Number(current.getAttributes('heading')['level'] ?? 0),
    marks: formats.map(({ mark }) => current.isActive(mark)),
    nodes: blocks.map(({ node }) => current.isActive(node)),
    table: current.isActive('table'),
    undo: current.can().undo(),
    redo: current.can().redo(),
  }) });
  return <div className="difm-editor-toolbar" role="group" aria-label="Formatting">
    <select aria-label="Heading style" value={state.heading} onChange={(event) => {
      const level = Number(event.target.value) as 0 | 1 | 2 | 3 | 4 | 5 | 6;
      const chain = editor.chain().focus();
      if (level) chain.setHeading({ level }).run();
      else chain.setParagraph().run();
    }}>
      <option value={0}>Paragraph</option>
      {[1, 2, 3, 4, 5, 6].map((level) => <option key={level} value={level}>Heading {level}</option>)}
    </select>
    {formats.map(({ name, mark }, i) => <button key={mark} type="button" aria-pressed={state.marks[i]}
      onClick={() => editor.chain().focus().toggleMark(mark).run()}>{name}</button>)}
    {blocks.map(({ name, node }, i) => <button key={node} type="button" aria-pressed={state.nodes[i]}
      onClick={() => toggleBlock({ editor, node })}>{name}</button>)}
    <LinkControl editor={editor} />
    <TableControls editor={editor} active={state.table} />
    <ImageControl editor={editor} images={images} />
    <button type="button" disabled={!state.undo} onClick={() => editor.chain().focus().undo().run()}>Undo</button>
    <button type="button" disabled={!state.redo} onClick={() => editor.chain().focus().redo().run()}>Redo</button>
  </div>;
}

function toggleBlock({ editor, node }: { editor: Editor; node: typeof blocks[number]['node'] }) {
  const chain = editor.chain().focus();
  switch (node) {
    case 'bulletList': return chain.toggleBulletList().run();
    case 'orderedList': return chain.toggleOrderedList().run();
    case 'taskList': return chain.toggleTaskList().run();
    case 'blockquote': return chain.toggleBlockquote().run();
    case 'codeBlock': return chain.toggleCodeBlock().run();
  }
}
