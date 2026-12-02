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

## Browser verification

The eight cases began as individual imports through **Skills → Import from Hermes**. The browser walkthrough ran on macOS in visible Chrome at `http://localhost:5189/` using a fresh DIFM data directory and Chrome profile. The local engine accounts supplied the provider sessions. The source text for planning, writing, and transcript cases came from supplied work examples. The research cases asked for live public sources.

The catalog rendered 44 entries. Apple Reminders showed `missing: remindctl` and the upstream Homebrew hint. The GitHub skill installed disabled and became enabled after its terminal grant. [Prerequisite](hermes-skills-2026-12-01/01-missing-prerequisite.png) · [Capability review](hermes-skills-2026-12-01/02-skill-capability.png)

The first install attempt found a missing manifest schema declaration. The browser host was restarted after the manifest fix. DIFM accepts one active chat reply at a time, so concurrent submissions returned HTTP 400 and the affected requests were retried serially.

### Results

| Skill | Engine | Observed result | Verdict |
| --- | --- | --- | --- |
| `meeting-action-items` | Claude Code | Cited the Dec 8 launch decision and Marco's Dec 4 action. Kept support and monitoring unassigned, and left the Dec 10 retro as a proposal. | Pass [Screenshot](hermes-skills-2026-12-01/meeting-action-items.png) |
| `document-to-action-items` | Claude Code | Cited §2.1–§3 and separated mandatory, conditional, and suggested items. Flagged the missing final approver. | Pass [Screenshot](hermes-skills-2026-12-01/document-to-action-items.png) |
| `weekly-review-planning` | Claude Code | Saved **Launch Week Review** in Notes. Allocated five hours to commitments and one to buffer, and deferred the deck refresh. | Pass [Screenshot](hermes-skills-2026-12-01/weekly-review-planning.png) |
| `architecture-diagram` | Claude Code | Saved **beta-notifications.html** to Library and returned its reference. The SVG used the requested protocols, queue boundary, and synchronous and asynchronous paths. | Pass [Screenshot](hermes-skills-2026-12-01/architecture-diagram.png) |
| `grounded-citations` | Claude Code | Retrieved IANA and the official RFC 2606 text with `web.fetch`. The ledger recorded canonical URLs and UTC timestamps. The reply explained the switch to the publisher's plain-text copy after the original redirect. | Pass [Screenshot](hermes-skills-2026-12-01/grounded-citations.png) |
| `obsidian` | Codex | Saved **Beta Launch.md** to Library. The persisted artifact request contained the YAML properties, both Runbook links, launch date, and queue-health checklist. | Pass [Screenshot](hermes-skills-2026-12-01/obsidian.png) |
| `arxiv` | Codex | Fetched the canonical arXiv record with `web.fetch` and reported the exact title, first three authors, original submission date, and contribution. | Pass [Screenshot](hermes-skills-2026-12-01/arxiv.png) |
| `youtube-content` | Gemini 4 Neon (High) via `agy` | Preserved 00:00, 01:24, 03:12, and 06:05, identified the excerpt as partial, and returned a two-sentence summary. | Pass [Screenshot](hermes-skills-2026-12-01/youtube-content.png) |

Claude Code also used `skill.import` to install `songwriting-and-ai-music`. After the in-chat approval, `skill.search` found it enabled as `skill-hermes-songwriting-and-ai-music`. [Approval](hermes-skills-2026-12-01/03-chat-import-approval.png) · [Result](hermes-skills-2026-12-01/04-chat-import-result.png)

The browser plugin catalog search for `Vault` returned the enabled Obsidian import and the bundled Hermes Skills plugin. DIFM's hand-check checked macOS behavior. Windows and Linux use the platform and prerequisite logic in the adapter.

### Exact chat requests

#### meeting-action-items

```text
/skill meeting-action-items
Turn these launch meeting notes into a decisions and action-items brief with short source quotes. Leave unresolved owners or dates visible. Draft only.
[1] Priya: We agreed to launch to the beta group on Dec 8.
[2] Marco: I’ll send the onboarding draft by Dec 4.
[3] Support coverage for launch day is still unassigned.
[4] API monitoring begins at launch, but we have not picked an owner.
[5] Dec 10 was a suggestion for retro, not agreed.
```

#### document-to-action-items

```text
/skill document-to-action-items
Extract obligations from this handoff excerpt into a cited review table. Keep mandatory, conditional, and suggested items distinct.
§2.1: Ops shall export the signed inventory by Dec 7.
§2.2: If the shipment is delayed by more than two days, Procurement must notify the vendor within 24 hours of confirmation.
§2.3: A post-handoff check-in the following week is encouraged.
§3: The final approver has not been designated.
```

#### weekly-review-planning

```text
/skill weekly-review-planning
Plan next week around these commitments and save the result to DIFM Notes as Launch Week Review. My actual planning capacity is 6 hours after meetings. Vendor signoff takes 2h and is due Tue. Ship notes need 2h by Thu. QA follow-up needs 1h and is waiting on Marco until Wed. A 3h deck refresh is optional. Keep a buffer and show what gets deferred.
```

#### architecture-diagram

```text
/skill architecture-diagram
Create a downloadable HTML architecture diagram in the DIFM Library named beta-notifications.html. Show Browser → API (HTTPS), API → Job Queue (enqueue), Job Queue → Worker (consume), and Worker → Mail Provider (SMTP). Highlight the queue boundary and label sync versus async flow. Link the saved artifact.
```

#### grounded-citations

```text
/skill grounded-citations
Using live retrieval from https://www.iana.org/help/example-domains and https://www.rfc-editor.org/rfc/rfc2606, explain why Example Domain is safe to use in documentation and whether its website should support production applications. Return a numbered evidence ledger with the source URLs and observation times. Cite the two claims inline.
```

#### obsidian

```text
/skill obsidian
Create a portable Markdown note called Beta Launch.md in the DIFM Library. Preserve YAML properties project: beta and tags: [launch]. Add an explicit wikilink to the note Runbook and its Monitoring heading. Include the agreed beta launch date of December 8, 2026 and a checklist item for verifying queue health. Return the saved reference.
```

#### arxiv

```text
/skill arxiv
Verify arXiv paper 1706.03762 live. Give the exact title, first three authors, submission date, canonical arXiv abstract URL, and a one-sentence statement of the contribution using the abstract.
```

#### youtube-content

```text
/skill youtube-content
Turn this supplied YouTube transcript excerpt from our onboarding recording into four timestamped chapters and a two-sentence summary. Preserve the exact source timestamps.
00:00 Dani: Today we’ll register a sandbox and create a test project.
01:24 Dani: Open Settings, select New Sandbox, and choose the EU region.
03:12 Dani: Use the project wizard, enter Demo Relay, and turn on test events.
06:05 Dani: Open the activity log and check that the test event appears once.
```

### Gates and cleanup

`npm run gates` passed before the merges and again after merging `origin/main` through `d3b7f9e`. Vite reported its usual chunk-size warning. The walkthrough used browser mode and the gate command covered lint, typechecking, and build.

Stopped the two browser host instances by PID (`51236` and `69255`), and stopped the isolated Chrome instance by PID (`28190`). Confirmed that their recorded child processes had exited and that ports `5189` and `9519` had no listeners.
