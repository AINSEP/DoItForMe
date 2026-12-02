import { useEffect, useRef, useState } from 'react';
import { Extension, generateJSON, Mark } from '@tiptap/core';
import { EditorContent, useEditor, useEditorState, type Editor } from '@tiptap/react';
import { TableKit } from '@tiptap/extension-table';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import StarterKit from '@tiptap/starter-kit';
import { libraryImage, type EditorImageSource } from './images.js';
import { safeLink, type EditorIcon } from './toolbar.js';
import { SimpleMenus, SimpleToolbar, ToolMenu } from './simple-controls.js';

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
  html: string; readOnly?: boolean; label: string; imageSource?: EditorImageSource; Glyph: EditorIcon;
  onChange: (html: string) => void; onSelection: (selection: Selection | null) => void;
};

function selectedText(editor: Editor) {
  const { from, to, empty } = editor.state.selection;
  return empty ? null : { from, to, text: editor.state.doc.textBetween(from, to, '\n') };
}

function FindReplace({ editor, Glyph }: { editor: Editor; Glyph: EditorIcon }) {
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
  return <ToolMenu label="Find and replace" icon={<Glyph name="search-line" />}>
    <div className="difm-simple-fields" role="group" aria-label="Find and replace">
      <label>Find <input value={query} onChange={(event) => find(event.target.value)} /></label>
      <label>Replace with <input value={replacement} onChange={(event) => replace(event.target.value)} /></label>
      <div><button type="button" onClick={() => next(false)}>Find next</button>
        <button type="button" onClick={() => next(true)}>Replace</button></div>
      {status && <span role="status">{status}</span>}
    </div>
  </ToolMenu>;
}

function ImageUpload({ editor, input }: { editor: Editor; input: React.RefObject<HTMLInputElement | null> }) {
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
    <input hidden ref={input} type="file" accept="image/png,image/jpeg,image/gif,image/webp" aria-label="Choose image"
      onChange={(event) => { insert(event.currentTarget.files?.[0]); event.currentTarget.value = ''; }} />
    {issue && <span role="alert">{issue}</span>}
  </>;
}

function WordCount({ editor }: { editor: Editor }) {
  const words = useEditorState({ editor, selector: ({ editor: current }) => current.getText().trim().match(/\S+/gu)?.length ?? 0 });
  return <span>{words} {words === 1 ? 'word' : 'words'}</span>;
}

export function WordProcessor({ html, label, readOnly, imageSource, Glyph, onChange, onSelection }: Props) {
  const source = useRef(imageSource);
  source.current = imageSource;
  const [paged, setPaged] = useState(true);
  const upload = useRef<HTMLInputElement>(null);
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
    {editor && !readOnly && <>
      <SimpleToolbar editor={editor} images={imageSource?.images ?? []} upload={() => upload.current?.click()} Glyph={Glyph}
        extras={<FindReplace editor={editor} Glyph={Glyph} />} />
      <SimpleMenus editor={editor} />
      <ImageUpload editor={editor} input={upload} />
    </>}
    <div className="difm-word-canvas"><EditorContent editor={editor} /></div>
    <footer className="difm-word-status">
      {editor && <WordCount editor={editor} />}
      <button className="difm-simple-tool" type="button" aria-label="Page view" title="Page view" aria-pressed={paged} onClick={() => setPaged(!paged)}>
        <Glyph name="file-list-2-line" />
      </button>
    </footer>
  </div>;
}

function editorJSON(editor: Editor, html: string) {
  return generateJSON(html, editor.extensionManager.extensions);
}
