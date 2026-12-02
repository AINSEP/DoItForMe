# Hermes skills in Do It For Me

Source checkout `64a0dbbceddb39f81e54f01cc83b48d403b40274`. The bundled plugin contains 12 adapted workflows. The import catalog covers all 44 entries under upstream `skills/` and preserves the Nous Research MIT notice and any local notices. The paid or account-backed services are optional for workflows that accept user-supplied evidence.

## Curation

| Category | Skill | Decision | Reason |
| --- | --- | --- | --- |
| apple | `apple-notes` | Excluded | Requires memo CLI and macOS Notes permission. |
| apple | `apple-reminders` | Excluded | Requires remindctl CLI and macOS Reminders permission. |
| apple | `findmy` | Excluded | Requires Peekaboo and macOS accessibility and Find My permission. |
| apple | `imessage` | Excluded | Requires imsg CLI and macOS Messages permission. |
| autonomous-ai-agents | `claude-code` | Excluded | DIFM already launches Claude Code. The upstream nested PTY workflow requires additional CLI orchestration. |
| autonomous-ai-agents | `codex` | Excluded | DIFM already launches Codex. The skill requires nested CLI execution and session handling. |
| autonomous-ai-agents | `computer-use` | Excluded | The upstream desktop provider, interactive computer controls, and browser execution have no equivalent across DIFM engines. |
| autonomous-ai-agents | `hermes-agent` | Excluded | The workflow configures and runs Hermes Agent itself. |
| creative | `architecture-diagram` | Bundled | Create a diagram and save the self-contained SVG or HTML in Library. |
| creative | `ascii-video` | Excluded | Requires FFmpeg, font assets, and upstream renderer scripts. |
| creative | `baoyu-infographic` | Excluded | Requires an image-generation adapter, layout references, and rendered artifact support. |
| creative | `claude-design` | Excluded | Requires the referenced design toolkit and artifact-preview hooks. |
| creative | `humanizer` | Bundled | Edit text while preserving facts, voice, and citations. |
| creative | `manim-video` | Excluded | Requires Python packages, FFmpeg, and a video renderer. |
| creative | `p5js` | Excluded | Large coding-oriented reference with browser preview and filesystem setup. |
| creative | `popular-web-designs` | Excluded | Depends on separately shipped design templates and a preview workflow. |
| creative | `songwriting-and-ai-music` | Bundled | Write original lyrics and an optional music-generation brief. |
| devops | `sdlc-review` | Excluded | Depends on Hermes Kanban handoffs and review state. |
| email | `email-inbox-triage` | Bundled | Prioritize supplied threads and draft replies for review. |
| email | `himalaya` | Excluded | Requires Himalaya CLI and a configured mail account. |
| media | `youtube-content` | Bundled | Turn a supplied transcript into chapters, summaries, or other copy. |
| note-taking | `obsidian` | Bundled | Read and export user-supplied Obsidian Markdown with wikilinks intact. |
| productivity | `document-to-action-items` | Bundled | Extract obligations, deadlines, and evidence from shared documents. |
| productivity | `google-workspace` | Excluded | Requires gws OAuth or the upstream Python fallback. |
| productivity | `maps` | Excluded | Requires Python scripts for external APIs and service-specific throttling. |
| productivity | `meeting-action-items` | Bundled | Extract decisions, owners, deadlines, and open questions. |
| productivity | `microsoft-office` | Excluded | Requires upstream Python scripts and local Office document tooling. |
| productivity | `pdf` | Excluded | Requires upstream Python dependencies and scripts for its full editing workflow. |
| productivity | `product-price-monitor` | Excluded | Requires Hermes watch state, blueprint, and recurring delivery. |
| productivity | `teams-meeting-pipeline` | Excluded | Requires the Hermes Teams pipeline and Microsoft Graph setup. |
| productivity | `weekly-review-planning` | Bundled | Plan a weekly reset from available commitments and actual capacity. |
| research | `arxiv` | Bundled | Verify open arXiv records with canonical abstract-page citations. |
| research | `competitor-news-monitor` | Excluded | Requires Hermes watch state, scheduling blueprint, and delivery. |
| research | `grounded-citations` | Bundled | Build evidence-backed answers with verified source URLs. |
| social-media | `xurl` | Excluded | Requires xurl and a configured X account. |
| software-development | `codebase-inspection` | Excluded | Requires the pygount CLI. |
| software-development | `dogfood` | Excluded | Requires an interactive browser tool with actions and screenshot capture. |
| software-development | `github` | Excluded | Requires an authenticated gh CLI. |
| software-development | `requesting-code-review` | Excluded | Engineering workflow for review, verification, and fixups. Outside this bundle’s primary use cases. |
| software-development | `simplify-code` | Excluded | Requires parallel agent delegation. |
| software-development | `spike` | Excluded | Engineering workflow for throwaway prototypes. Outside this bundle’s primary use cases. |
| software-development | `systematic-debugging` | Excluded | Engineering workflow for root-cause analysis. Outside this bundle’s primary use cases. |
| software-development | `test-driven-development` | Excluded | Engineering workflow for red-green-refactor. Outside this bundle’s primary use cases. |
| web | `blocked-page-recovery` | Bundled | Find publicly available alternate sources and label provenance. |

## Import and use

Open **Skills → Import from Hermes** to filter and import individual workflows. The bundled plugin is available in **Agent Plugins**. In Claude Code or Codex chat, use `skill.catalog` with `source: "hermes"` and optionally a query, then use `skill.import` with the source and skill name. Chat import uses the existing command approval flow. `skill.search`, `plugin.search`, and `plugin.readFile` find installed instructions. Put `/skill NAME` at the start of a request to select an enabled skill directly, including when using Antigravity for text workflows.

Skill prerequisites are checked against the running host and its executable search path. A missing command or variable is shown with a setup hint. The host checks whether the executable or variable exists. Account login and third-party permissions may still be needed. For an imported skill with terminal or file access, the Skills page asks for a per-skill grant. With Claude Code or Codex, the host makes the skill's approved capability available for an explicit `/skill` turn. Then each exact CLI invocation or local path asks for its own approval. Disabling the plugin revokes its grant.

| Upstream name | DIFM destination | Scope |
| --- | --- | --- |
| `terminal`, `process`, `execute_code` | `skill.terminal` | One approved executable and argument list. Stateful sessions and PTY behavior are unavailable. |
| `read_file`, `search_files`, `list_files` | `skill.fileRead` | Approved UTF-8 text files and bounded directory listings. For files shared in chat, use `library.get` or `pdf.extract`. |
| `write_file`, `patch`, `apply_patch` | `skill.fileWrite` | Approved full-text create or replace. Chat artifacts use `library.import`. The original patch input format requires conversion. |
| `browser`, `browser_exec`, `browser_navigate`, `web_extract` | `web.fetch` | Public text retrieval. Workflows requiring interactive browser control remain unavailable. |
| `web_search` | `plugin.callRead` → Web Search | Requires an enabled and configured Web Search plugin. |
| `vision`, `vision_analyze` | Chat image attachments | Uses the engine's attachment support. |
| `memory`, `memory_search` | `memory.search`, `memory.propose` | Uses DIFM's memory and proposal workflow. |
| `cronjob` | `schedule.list`, `schedule.propose`, `schedule.pause` | Existing DIFM scheduling and approval semantics. |
| `send_message` | `messaging.send` | Requires a connected messaging channel and approval. |
| `skill_view` | `plugin.readFile` | Installed, enabled plugins. |
| `delegate_task` | Current chat for self-contained steps | Parallel delegation has no adapter. |

The source index contains the compatibility decisions. Upstream instructions that need the Hermes engine, runtime files, or a Python sidecar are marked unsupported. Code fences in imported instructions preserve upstream examples. The adapted bundle uses DIFM's approved content, Library artifacts, and public web command where applicable.
