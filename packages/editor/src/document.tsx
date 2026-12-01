import { useEffect, useId, useRef, useState } from 'react';
import { Extension, generateJSON, Mark } from '@tiptap/core';
import { EditorContent, useEditor, useEditorState, type Editor } from '@tiptap/react';
import { TableKit } from '@tiptap/extension-table';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import StarterKit from '@tiptap/starter-kit';
import { libraryImage, type EditorImageSource } from './images.js';
import { FormattingToolbar, safeLink } from './toolbar.js';

const fonts = ['Arial', 'Georgia', 'Verdana', 'Courier New', 'Times New Roman'];
const alignments = ['left', 'center', 'right', 'justify'];

const Typeface = Mark.create({
  name: 'typeface',
  addAttributes: () => ({
    font: { default: null, parseHTML: (element) => element.style.fontFamily.replace(/['"]/gu, '') || null,
      renderHTML: ({ font }) => font ? { style: `font-family: ${font}` } : {} },
    size: { default: null, parseHTML: (element) => element.style.fontSize || null,
      renderHTML: ({ size }) => size ? { style: `font-size: ${size}` } : {} },
    color: { default: null, parseHTML: (element) => element.style.color || null,
      renderHTML: ({ color }) => color ? { style: `color: ${color}` } : {} },
  }),
  parseHTML: () => ['font-family', 'font-size', 'color'].map((style) => ({ style, consuming: false })),
  renderHTML: ({ HTMLAttributes }) => ['span', HTMLAttributes, 0],
});

const Alignment = Extension.create({
  name: 'paragraphAlignment',
  addGlobalAttributes: () => [{
    types: ['heading', 'paragraph'],
    attributes: { align: { default: null,
      parseHTML: (element) => alignments.find((value) => value === element.style.textAlign) ?? null,
      renderHTML: ({ align }) => align ? { style: `text-align: ${align}` } : {} },
    },
  }],
});

type Selection = { from: number; to: number; text: string };
type Props = {
  html: string; readOnly?: boolean; label: string; imageSource?: EditorImageSource;
  onChange: (html: string) => void; onSelection: (selection: Selection | null) => void;
};

function selectedText(editor: Editor) {
  const { from, to, empty } = editor.state.selection;
  return empty ? null : { from, to, text: editor.state.doc.textBetween(from, to, '\n') };
}

function FindReplace({ editor }: { editor: Editor }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [query, find] = useState('');
  const [replacement, replace] = useState('');
  const [status, report] = useState('');
  const next = (edit: boolean) => {
    const matches: number[] = [];
    if (query) editor.state.doc.descendants((node, pos) => {
      if (!node.isTextblock) return true;
      const text = node.textBetween(0, node.content.size, '', '\uFFFC');
      for (let i = text.indexOf(query); i >= 0; i = text.indexOf(query, i + query.length)) matches.push(pos + i + 1);
      return false;
    });
    if (!matches.length) return report(query ? 'No matches.' : 'Enter text to find.');
    const selection = editor.state.selection;
    const matchingSelection = matches.includes(selection.from) && selection.to === selection.from + query.length;
    const from = edit && matchingSelection ? selection.from : (matches.find((position) => position >= selection.to) ?? matches[0]!);
    if (edit) editor.view.dispatch(editor.state.tr.insertText(replacement, from, from + query.length));
    else editor.chain().focus().setTextSelection({ from, to: from + query.length }).run();
    report(edit ? 'Replaced match.' : `Match ${matches.indexOf(from) + 1} of ${matches.length}.`);
  };
  return <>
    <button type="button" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(!open)}>Find and replace</button>
    {open && <div id={id} className="difm-editor-link" role="group" aria-label="Find and replace">
      <label>Find <input value={query} onChange={(event) => find(event.target.value)} /></label>
      <label>Replace with <input value={replacement} onChange={(event) => replace(event.target.value)} /></label>
      <button type="button" onClick={() => next(false)}>Find next</button>
      <button type="button" onClick={() => next(true)}>Replace</button>
      <span role="status">{status}</span>
    </div>}
  </>;
}

function DocumentStyles({ editor }: { editor: Editor }) {
  const state = useEditorState({ editor, selector: ({ editor: active }) => ({
    font: active.getAttributes('typeface')['font'] as string | null,
    size: active.getAttributes('typeface')['size'] as string | null,
    align: (active.getAttributes('heading')['align'] ?? active.getAttributes('paragraph')['align']) as string | null,
    underline: active.isActive('underline'),
  }) });
  return <div className="difm-editor-toolbar" role="group" aria-label="Document styles">
    <select aria-label="Font" value={state.font ?? ''} onChange={(event) =>
      editor.chain().focus().setMark('typeface', { font: event.target.value || null }).run()}>
      <option value="">Default font</option>
      {[...new Set([...fonts, ...(state.font ? [state.font] : [])])].map((font) => <option key={font}>{font}</option>)}
    </select>
    <select aria-label="Font size" value={state.size ?? ''} onChange={(event) =>
      editor.chain().focus().setMark('typeface', { size: event.target.value || null }).run()}>
      <option value="">Default size</option>
      {[...new Set(['10pt', '12pt', '14pt', '18pt', '24pt', '36pt', ...(state.size ? [state.size] : [])])].map((size) => <option key={size}>{size}</option>)}
    </select>
    <select aria-label="Alignment" value={state.align ?? 'left'} onChange={(event) => {
      const align = event.target.value;
      editor.chain().focus().updateAttributes('paragraph', { align }).updateAttributes('heading', { align }).run();
    }}>
      {alignments.map((align) => <option key={align} value={align}>{align[0]!.toUpperCase() + align.slice(1)}</option>)}
    </select>
    <button type="button" aria-pressed={state.underline} onClick={() => editor.chain().focus().toggleUnderline().run()}>Underline</button>
    <FindReplace editor={editor} />
    <ImageUpload editor={editor} />
  </div>;
}

function ImageUpload({ editor }: { editor: Editor }) {
  const input = useRef<HTMLInputElement>(null);
  const [issue, report] = useState('');
  const insert = (image?: File) => {
    if (!image) return;
    if (!/^image\/(?:png|jpeg|gif|webp)$/u.test(image.type) || image.size > 2_000_000) {
      report('Choose a PNG, JPEG, GIF, or WebP image up to 2 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (!editor.isDestroyed) editor.chain().focus().setImage({ src: String(reader.result), alt: image.name }).run();
      report('');
    };
    reader.onerror = () => report('Could not read the image.');
    reader.readAsDataURL(image);
  };
  return <>
    <button type="button" onClick={() => input.current?.click()}>Insert image</button>
    <input hidden ref={input} type="file" accept="image/png,image/jpeg,image/gif,image/webp" aria-label="Choose image"
      onChange={(event) => { insert(event.currentTarget.files?.[0]); event.currentTarget.value = ''; }} />
    {issue && <span role="alert">{issue}</span>}
  </>;
}

function WordCount({ editor }: { editor: Editor }) {
  const words = useEditorState({ editor, selector: ({ editor: current }) => current.getText().trim().match(/\S+/gu)?.length ?? 0 });
  return <span>{words} {words === 1 ? 'word' : 'words'}</span>;
}

export function WordProcessor({ html, label, readOnly, imageSource, onChange, onSelection }: Props) {
  const source = useRef(imageSource);
  source.current = imageSource;
  const [paged, setPaged] = useState(false);
  const editor = useEditor({
    extensions: [
      StarterKit.configure({ link: { openOnClick: false, isAllowedUri: (href) => safeLink({ href }) } }),
      Typeface, Alignment, TableKit, TaskList, TaskItem.configure({ nested: true }),
      libraryImage({ resolve: async (input) => source.current?.resolve(input), embedded: true }),
    ],
    content: html, immediatelyRender: false,
    editorProps: { attributes: { role: 'textbox', 'aria-label': label, 'aria-multiline': 'true' } },
    onUpdate: ({ editor: live }) => onChange(live.getHTML()),
    onSelectionUpdate: ({ editor: live }) => onSelection(selectedText(live)),
  });
  useEffect(() => {
    if (!editor || editor.getHTML() === html) return;
    editor.view.dispatch(editor.state.tr.setMeta('addToHistory', false).setMeta('preventUpdate', true)
      .replaceWith(0, editor.state.doc.content.size, editor.schema.nodeFromJSON(editorJSON(editor, html)).content));
  }, [editor, html]);
  useEffect(() => { editor?.setEditable(!readOnly, false); }, [editor, readOnly]);
  return <div className="difm-editor difm-word-processor" data-paged={paged}>
    <div className="difm-editor-toolbar" role="group" aria-label="Document view">
      <button type="button" aria-pressed={paged} onClick={() => setPaged(!paged)}>Page view</button>
      {editor && <WordCount editor={editor} />}
    </div>
    {editor && !readOnly && <><FormattingToolbar editor={editor} images={imageSource?.images ?? []} /><DocumentStyles editor={editor} /></>}
    <EditorContent editor={editor} />
  </div>;
}

function editorJSON(editor: Editor, html: string) {
  return generateJSON(html, editor.extensionManager.extensions);
}
