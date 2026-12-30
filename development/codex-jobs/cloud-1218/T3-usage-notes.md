# DIFM to-do: real tool usage notes (gpt-6.2-sol high) (Codex Cloud)
About 214 tool descriptors still carry the placeholder usageNote "Illustrative only…". Find them with `rg -n "Illustrative only"`. Replace each with a real note of one or two sentences: when to use the tool and when not to, the key input it needs, and what it returns. Base each note on the handler code, not on the tool's name. Don't change ids or schemas. Commit in batches, one commit per feature or package. If some notes are generated from a source file, edit the source and regenerate only if the generator is a plain node script without tsc. Otherwise edit the output and say so.

Read `development/codex-jobs/cloud-1218/_rules.md` first.
