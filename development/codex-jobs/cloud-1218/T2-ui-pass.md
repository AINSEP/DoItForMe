# DIFM to-do: UI pass (gpt-6.2-sol high) (Codex Cloud)
First read the Jini UI/UX skill at `node_modules/@jini-ai/ui/skills/ui-ux-design/SKILL.md`, or whatever path the package ships it under. Start from the Jini CSS: variables, admin-widgets, ui-kit and applyAdminTheme. Never hand-roll tokens.
1. Make the middle content column use the available width. Detail pages such as To-do detail (`#/tasks-to-do?task=…`) sit in a fixed-width card and leave a wide empty band on the right.
2. Do one consistent padding pass across the pages.
3. Restyle the remaining pages in the current theme: Slides, Sheets, the Docs/Tiptap toolbar, Library, Plugins, Secrets, Trash and the notifications popover. Sweep for grey fills and hard-coded hex, and use `--surface-*` variables.
4. Save the font choice (Inter or Geist) in settings instead of sessionStorage (renderer appearance.ts).
Make one commit per item. You can't take screenshots, so list each page you changed in the report for the owner's before-and-after check.

Read `development/codex-jobs/cloud-1218/_rules.md` first.
