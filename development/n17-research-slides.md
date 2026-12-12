# Saved research and Slides exports

Both issues were open at `0de64c4a`.

## Research

The existing SQL checked both URL strings in two sections. A viewport screenshot could not show the end of a long Doc or distinguish a citation label from its destination. The research check now reads the saved HTML independently of the editor, checks the two claims and the evidence warning, and includes the beginning and end in the judge prompt. The editor already preserves safe links. Save permissions and pending review are unchanged.

The targeted research test passed with a temporary SQLite database and two synthetic URLs. It reopened the Doc in WordProcessor, checked repeated citations and a long document ending in Sources, and rejected an unlinked claim, an omitted or duplicate reference and a missing warning. Tiptap logged a duplicate-extension warning during the fixture.

## Slides

The command already exports a saved revision by ID. The desktop instructions and playbook encouraged opening the editor. The chat card only describes preview props. Export guidance now keeps the current conversation and the editor explains how to save before exporting.

The targeted turn-policy test passed for new and resumed turns. Three browser fixture tests passed. They checked the draft lock, saved a revised heading, downloaded the revised PowerPoint file and exported by ID from main chat and the dock. The checks verified unchanged routes, revision, Library link, file hash and slide XML.

Both scenario files passed validation. The quick check, command guidance, playbook and repository guards passed. No live AI, external research, model grading, full test suite or packaged desktop checks ran. The browser fixtures exercised structured PowerPoint exports. PDF and PNG were checked for the draft lock only.
