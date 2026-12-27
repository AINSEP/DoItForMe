# Document command migration assessment

Compared the checkout with origin/main at `119c48b3` and checked both Jini capability indexes and the published `@jini-ai/office` 0.7.57 implementation.

- **Read.** Both implementations return plain text, headings and selection. Main also reports checklist state and caps the response at 40,000 characters and 500 headings. Jini returns the entire plain-text document.
- **Section edits.** Main already delegates text patches to Jini. Both implementations of `doc.replace_section` replace the body with Markdown and remove the old blocks, including tables and images in the replaced body. The command guidance now directs text-only corrections to the existing `doc.replace_text` command and describes the scope of section replacement. The regression test checks Spanish text, font, color, alignment, a table and a picture after a text correction, then checks that replacing an adjacent section leaves those blocks intact.
- **Image insertion.** Main accepts a guarded public HTTPS URL, supports `afterSection: 0` and provides the toolbar's user-only image read. Jini's registration uses a granted `source`, limits it to 512 characters and requires a positive section number or unique heading text. Keep the current image paths until a compatible binding can preserve these behaviors.
- **Save, undo and export.** Main tracks suggestion ownership per chat run, requires review for pending suggestions before export and settles only the current run's live draft before undo or export. Jini delegates persisted save and export policy to the host, and its undo goes directly to the persisted revision without settling the live draft. The command paths and approval rules stay as on main.

JINI GAP: expose formatting and media in bounded document reads, preserve unrequested blocks within section edits, and support main's live undo and image-placement contracts.

Jini check: `@jini-ai/office/docs` (`createDocCommands`, `registerDocImageCommand`, `readDocument` and `patchDocument`). The migration is deferred while these gaps are open.
