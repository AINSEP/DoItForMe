# Editor

`@difm/editor` exports a React TipTap editor for Markdown documents. Its formatting toolbar supports links, headings, lists and checklists, quotes, code, tables, and undo/redo. Switch to Markdown source to paste or copy Markdown directly. Import the optional stylesheet from `@difm/editor/style.css`.

Pass initial Markdown and an on-change callback. Key the component by document identity when switching records. The host owns persistence, unsaved edits, and image selection. The optional image source lists Library assets and resolves opaque IDs to display URLs. Markdown stores image references as `![label](library-image:id)`.

To move to Jini, publish as `@jini-ai/editor`, wire the host's image resolver, and carry over the React peer and pinned TipTap dependencies. Jini's existing CMS owns post schemas and its website media resolution. This package takes Markdown and a host image port.
