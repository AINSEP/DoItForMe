import { useEffect, useId, useRef, useState, type ComponentProps, type ComponentType, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useEditorState, type Editor } from '@tiptap/react';
import { BubbleMenu } from '@tiptap/react/menus';
import {
  AlignCenterIcon, AlignJustifyIcon, AlignLeftIcon, AlignRightIcon, BoldIcon, ChevronDownIcon, Code2Icon, HeadingIcon,
  ImagePlusIcon, ItalicIcon, LinkIcon, ListIcon, Redo2Icon, StrikeIcon, UnderlineIcon, Undo2Icon,
} from './tiptap-ui/icons.js';
import { Toolbar, ToolbarGroup } from './tiptap-ui/toolbar.js';
import { safeLink, type EditorIcon } from './toolbar.js';
import { imageReference, type EditorImage } from './images.js';

// The UI shell resolves another Tiptap 3 minor. This adapter supplies the editor
// constructed by this package to the official menu's structural editor API.
const EditorBubbleMenu = BubbleMenu as unknown as ComponentType<Omit<ComponentProps<typeof BubbleMenu>, 'editor'> & { editor: Editor }>;

export function ToolButton({ label, icon, onClick, pressed, disabled }: {
  label: string; icon: ReactNode; onClick: () => void; pressed?: boolean; disabled?: boolean;
}) {
  return <button type="button" className="difm-simple-tool" title={label} aria-label={label} aria-pressed={pressed}
    disabled={disabled} onMouseDown={(event) => event.preventDefault()} onClick={onClick}>{icon}</button>;
}

export function ToolMenu({ label, icon, children }: { label: string; icon: ReactNode; children: ReactNode }) {
  const panel = useId();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      if (root.current?.contains(document.activeElement)) trigger.current?.focus();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);
  return <div ref={root} className="difm-simple-menu">
    <button ref={trigger} type="button" className="difm-simple-tool" title={label} aria-label={label} aria-expanded={open}
      aria-controls={open ? panel : undefined} onMouseDown={(event) => event.preventDefault()} onClick={() => setOpen(!open)}>
      {icon}<ChevronDownIcon className="difm-menu-chevron" />
    </button>
    {open && <div data-menu-panel id={panel} className="difm-simple-menu-panel" aria-label={label} onClick={(event) => {
      if (event.target instanceof Element && event.target.closest('[data-close-menu]')) setOpen(false);
    }}>{children}</div>}
  </div>;
}

export function MenuAction({ name, run, active }: { name: string; run: () => void; active?: boolean }) {
  return <button type="button" data-close-menu aria-pressed={active} onMouseDown={(event) => event.preventDefault()} onClick={run}>{name}</button>;
}

const marks = [
  ['Bold', 'bold', <BoldIcon />], ['Italic', 'italic', <ItalicIcon />], ['Underline', 'underline', <UnderlineIcon />],
  ['Strikethrough', 'strike', <StrikeIcon />], ['Inline code', 'code', <Code2Icon />],
] as const;

function MarkButtons({ editor, bubble }: { editor: Editor; bubble?: boolean }) {
  const active = useEditorState({ editor, selector: ({ editor }) => marks.map(([, mark]) => editor.isActive(mark)) });
  return <>{marks.slice(0, bubble ? 3 : undefined).map(([label, mark, icon], index) =>
    <ToolButton key={mark} icon={icon} label={label} pressed={active[index]} onClick={() => editor.chain().focus().toggleMark(mark).run()} />)}</>;
}

const headingLevels = [1, 2, 3, 4, 5, 6] as const;
type Action = { name: string; run: () => void };
function blockActions(editor: Editor): Action[] {
  const chain = () => editor.chain().focus();
  return [
    { name: 'Paragraph', run: () => chain().setParagraph().run() },
    ...headingLevels.map((level) => ({ name: `Heading ${level}`, run: () => chain().setHeading({ level }).run() })),
    { name: 'Bullet list', run: () => chain().toggleBulletList().run() },
    { name: 'Numbered list', run: () => chain().toggleOrderedList().run() },
    { name: 'Checklist', run: () => chain().toggleTaskList().run() },
    { name: 'Blockquote', run: () => chain().toggleBlockquote().run() },
    { name: 'Code block', run: () => chain().toggleCodeBlock().run() },
    { name: 'Horizontal rule', run: () => chain().setHorizontalRule().run() },
    { name: 'Table', run: () => chain().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run() },
  ];
}

function LinkFields({ editor }: { editor: Editor }) {
  const [href, setHref] = useState(String(editor.getAttributes('link')['href'] ?? ''));
  const [error, report] = useState(false);
  const apply = () => {
    const value = href.trim();
    if (value && !safeLink({ href: value })) { report(true); return; }
    const chain = editor.chain().focus().extendMarkRange('link');
    if (value) chain.setLink({ href: value }).run();
    else chain.unsetLink().run();
    report(false);
  };
  return <form className="difm-simple-fields" onSubmit={(event) => { event.preventDefault(); apply(); }}>
    <label>Link URL <input type="text" value={href} onChange={(event) => setHref(event.target.value)} placeholder="https://example.com" /></label>
    <div><button type="submit">Apply link</button>
      <button type="button" data-close-menu onClick={() => editor.chain().focus().extendMarkRange('link').unsetLink().run()}>Remove link</button></div>
    {error && <small role="alert">Enter an HTTP, HTTPS, or mailto URL.</small>}
  </form>;
}

const fonts = ['Arial', 'Georgia', 'Verdana', 'Courier New', 'Times New Roman'];
const aligns = [['left', AlignLeftIcon], ['center', AlignCenterIcon], ['right', AlignRightIcon], ['justify', AlignJustifyIcon]] as const;

function Styles({ editor }: { editor: Editor }) {
  const state = useEditorState({ editor, selector: ({ editor: current }) => ({
    font: current.getAttributes('typeface')['font'] as string | null,
    size: current.getAttributes('typeface')['size'] as string | null,
    align: current.getAttributes('heading')['align'] ?? current.getAttributes('paragraph')['align'],
  }) });
  return <>
    <ToolMenu label="Font and size" icon={<span className="difm-font-icon">Aa</span>}>
      <div className="difm-simple-fields">
        <label>Font <select value={state.font ?? ''} onChange={(event) => editor.chain().focus().setMark('typeface', { font: event.target.value || null }).run()}>
          <option value="">Default font</option>{[...new Set([...fonts, ...(state.font ? [state.font] : [])])].map((font) => <option key={font}>{font}</option>)}
        </select></label>
        <label>Font size <select value={state.size ?? ''} onChange={(event) => editor.chain().focus().setMark('typeface', { size: event.target.value || null }).run()}>
          <option value="">Default size</option>{[...new Set(['10pt', '12pt', '14pt', '18pt', '24pt', '36pt', ...(state.size ? [state.size] : [])])].map((size) => <option key={size}>{size}</option>)}
        </select></label>
      </div>
    </ToolMenu>
    <ToolMenu label="Alignment" icon={<AlignLeftIcon />}>
      {aligns.map(([align, Icon]) => <button key={align} type="button" data-close-menu aria-pressed={(state.align ?? 'left') === align}
        onMouseDown={(event) => event.preventDefault()} onClick={() => editor.chain().focus().updateAttributes('paragraph', { align }).updateAttributes('heading', { align }).run()}>
        <Icon />{align[0]!.toUpperCase() + align.slice(1)}
      </button>)}
    </ToolMenu>
  </>;
}

function TableMenu({ editor, Glyph }: { editor: Editor; Glyph: EditorIcon }) {
  const active = useEditorState({ editor, selector: ({ editor }) => editor.isActive('table') });
  const chain = () => editor.chain().focus();
  return <ToolMenu label="Table" icon={<Glyph name="table-line" />}>
    <MenuAction name="Insert table" run={() => chain().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()} />
    {active && <>
      <MenuAction name="Add row" run={() => chain().addRowAfter().run()} />
      <MenuAction name="Add column" run={() => chain().addColumnAfter().run()} />
      <MenuAction name="Delete row" run={() => chain().deleteRow().run()} />
      <MenuAction name="Delete column" run={() => chain().deleteColumn().run()} />
      <MenuAction name="Delete table" run={() => chain().deleteTable().run()} />
    </>}
  </ToolMenu>;
}

export function SimpleToolbar({ editor, images, upload, Glyph, extras }: {
  editor: Editor; images: readonly EditorImage[]; upload: () => void; Glyph: EditorIcon; extras: ReactNode;
}) {
  const state = useEditorState({ editor, selector: ({ editor }) => ({ undo: editor.can().undo(), redo: editor.can().redo() }) });
  const actions = blockActions(editor);
  return <Toolbar>
    <ToolbarGroup aria-label="History">
      <ToolButton label="Undo" icon={<Undo2Icon />} disabled={!state.undo} onClick={() => editor.chain().focus().undo().run()} />
      <ToolButton label="Redo" icon={<Redo2Icon />} disabled={!state.redo} onClick={() => editor.chain().focus().redo().run()} />
    </ToolbarGroup>
    <ToolbarGroup aria-label="Paragraph">
      <ToolMenu label="Heading and paragraph" icon={<HeadingIcon />}>{actions.slice(0, 7).map((action) => <MenuAction key={action.name} {...action} />)}</ToolMenu>
      <ToolMenu label="Lists and blocks" icon={<ListIcon />}>{actions.slice(7, -1).map((action) => <MenuAction key={action.name} {...action} />)}</ToolMenu>
      <Styles editor={editor} />
    </ToolbarGroup>
    <ToolbarGroup aria-label="Text marks">
      <MarkButtons editor={editor} />
    </ToolbarGroup>
    <ToolbarGroup aria-label="Insert">
      <ToolMenu label="Link" icon={<LinkIcon />}><LinkFields editor={editor} /></ToolMenu>
      <ToolMenu label="Image" icon={<ImagePlusIcon />}>
        <MenuAction name="Upload image" run={upload} />
        {images.map((image) => <MenuAction key={image.id} name={image.label} run={() => editor.chain().focus()
          .setImage({ src: imageReference(image), alt: image.label }).run()} />)}
      </ToolMenu>
      <TableMenu editor={editor} Glyph={Glyph} />
    </ToolbarGroup>
    <ToolbarGroup aria-label="Document tools">{extras}</ToolbarGroup>
  </Toolbar>;
}

function slashMatch(editor: Editor) {
  const { empty, $from } = editor.state.selection;
  if (!empty || !$from.parent.isTextblock) return;
  const prefix = $from.parent.textBetween(0, $from.parentOffset);
  const match = /^\/([^/\n]*)$/u.exec(prefix);
  if (match) return { from: $from.start(), to: $from.pos, filter: match[1]!.trim().toLowerCase() };
}

function SlashMenu({ editor }: { editor: Editor }) {
  const context = useEditorState({ editor, selector: ({ editor }) => slashMatch(editor) });
  const [dismissed, dismiss] = useState('');
  const [index, setIndex] = useState(0);
  const [position, setPosition] = useState<{ left: number; top: number }>();
  const key = context ? `${context.from}:${context.to}:${context.filter}` : '';
  const from = context?.from;
  const showing = Boolean(key && dismissed !== key);
  const actions = context ? blockActions(editor).filter(({ name }) => name.toLowerCase().includes(context.filter)) : [];
  const run = (action: Action) => {
    if (!context) return;
    editor.chain().focus().deleteRange({ from: context.from, to: context.to }).run();
    action.run();
    dismiss(key);
  };
  useEffect(() => { setIndex(0); }, [key]);
  useEffect(() => {
    if (!showing || from === undefined) return;
    const move = () => {
      const caret = editor.view.coordsAtPos(from);
      const left = Math.max(8, Math.min(caret.left, window.innerWidth - 248));
      const height = Math.min(296, window.innerHeight - 16);
      const top = caret.bottom + height + 8 <= window.innerHeight ? caret.bottom + 8 : Math.max(8, caret.top - height - 8);
      setPosition({ left, top });
    };
    const blur = () => dismiss(key);
    move();
    window.addEventListener('scroll', move, true);
    window.addEventListener('resize', move);
    editor.on('blur', blur);
    return () => {
      window.removeEventListener('scroll', move, true);
      window.removeEventListener('resize', move);
      editor.off('blur', blur);
    };
  }, [editor, showing, from, key]);
  useEffect(() => {
    if (!showing) return;
    const handle = (event: KeyboardEvent) => {
      if (!['ArrowDown', 'ArrowUp', 'Enter', 'Escape'].includes(event.key)) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.key === 'Escape') dismiss(key);
      else if (event.key === 'Enter') { const action = actions[index]; if (action) run(action); }
      else if (actions.length) setIndex((previous) => (previous + (event.key === 'ArrowDown' ? 1 : -1) + actions.length) % actions.length);
    };
    const dom = editor.view.dom;
    dom.addEventListener('keydown', handle, true);
    return () => dom.removeEventListener('keydown', handle, true);
  }, [editor, key, showing, index, actions]);
  if (!showing || !position) return null;
  return createPortal(<div className="difm-slash-menu" role="listbox" aria-label="Slash commands" style={{ position: 'fixed', ...position }}>
    {actions.length ? actions.map((action, i) => <button type="button" key={action.name} role="option" aria-selected={index === i}
      onMouseDown={(event) => event.preventDefault()} onClick={() => run(action)}>{action.name}</button>) : <span>No matching commands</span>}
  </div>, document.body);
}

export function SimpleMenus({ editor }: { editor: Editor }) {
  const id = useId();
  return <>
    <EditorBubbleMenu editor={editor} pluginKey={`format-${id}`} options={{ placement: 'top', offset: 8 }}
      shouldShow={({ state }) => editor.isEditable && !state.selection.empty}>
      <Toolbar variant="floating" aria-label="Selection formatting"><MarkButtons editor={editor} bubble />
        <ToolMenu label="Selection link" icon={<LinkIcon />}><LinkFields editor={editor} /></ToolMenu></Toolbar>
    </EditorBubbleMenu>
    <SlashMenu editor={editor} />
  </>;
}
