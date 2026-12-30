# DIFM to-do: finish the remaining translations (gpt-6.1-sol, medium effort) (Codex Cloud)
Branch `origin/codex/translations-22` (fe4e054) has the 22-language picker, RTL and export work. Bring it in with `git merge origin/codex/translations-22`. In conflicts, keep main's code and redo the translation part on top. Then find the languages and keys still missing against the English source dictionaries, and fill them in with natural UI wording. Keep placeholders such as `{name}` exactly, and don't translate command ids. Make one commit per language, plus the merge commit.

Read `development/codex-jobs/cloud-1218/_rules.md` first.
