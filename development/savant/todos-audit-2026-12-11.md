Line numbers below count the provided `todos.md` text. I audited every open `- [ ]` item.

| Line | First 8 words | Verdict | Evidence |
|---:|---|---|---|
| 9 | Middle content column wastes the right side | OPEN | No commit or merged PR delivering the middle-column width fix. |
| 10 | Padding pass across pages | OPEN | No evidence; UI padding work exists but not this page-wide pass. |
| 11 | Merge it, then verify on a real build | OPEN | No commit/PR evidence for the merge-and-screenshot verification. |
| 14 | TOP PRIORITY demo reliability | OPEN | Demo work exists, but the owner decision and reliable demo set are still unproven. |
| 15 | App-to-app standard | OPEN | No commit/PR evidence for MCP/A2A app-to-app standard. |
| 25 | Search extraction | OPEN | Related search commits exist, but no evidence the 0.7.12 ranking comparison was finished. |
| 27 | Chat header: the new chat icon | DONE | `a0cc5d89` separates chat header actions and uses a new-chat glyph. |
| 28 | Add this to my calendar failed | LIKELY DONE | Calendar went local (`853ae806`) and eval fixes landed (PR #30, #31); the exact plain-phrasing request is not proven. |
| 34 | ipc.difm.audio.request errors | DONE | `f395c750` cancels closing voice IPC and drains recordings; `2cf56894` reports audio-IPC verification. |
| 35 | DASHBOARD above Chat in the nav | LIKELY DONE | Dashboard work landed (`a6125f9f`, `07121e80`); the requested mockup-first choice is unproven. |
| 39 | Dev watcher: browser-mode HMR | OPEN | No commit/PR evidence for browser HMR or main auto-restart. |
| 40 | Gate guards: icon button without tooltip | LIKELY DONE | Renderer UI guards were hardened (`17546be7`, `69dfdc91`, `3336e577`); exact rule set unproven. |
| 41 | Self-solving anti-cheat test loop | OPEN | No evidence; owner approval still absent. |
| 42 | Restyle the remaining pages | LIKELY DONE | Many theme/UI commits landed (`ec95a817`, `07ce5d0a`, `1c90d788`); full page sweep unproven. |
| 43 | Stickies follow-ups | LIKELY DONE | Stickies work landed (`2d421a8a`, `3450f804`, `71618512`); Mac Electron checks unproven. |
| 48 | Swappable design systems | OPEN | No commit/PR evidence importing a Jini appearance package. |
| 49 | White/black/purple design system | LIKELY DONE | Theme commits landed (`ec95a817`, `78073602`, `0fcc91bb`); full both-theme sweep unproven. |
| 50 | Font choice persists in saved settings | OPEN | No evidence; `274dfed7` kept it in sessionStorage. |
| 51 | Marketing logo | OPEN | No evidence; owner question only. |
| 52 | showMessageBox native dialogs | OPEN | Native-dialog files still exist; no commit/PR evidence they were audited. |
| 53 | OWNER QUESTIONS from doitforme-9b | OPEN | No evidence all three questions were resolved. |
| 57 | Unmerged local-only branches | STALE | Old local branches; inbox/approval work was superseded by closed PRs #9/#12 and later main commits. |
| 60 | Refactor job R1d | DONE | `91f3f0ff` composes the shared reporter; `440337a7` recovers shell/page crashes. |
| 68 | Memory profiling like Tovu's | DONE | `3cd7606c` extracts Admin and adds process memory diagnostics. |
| 75 | PostHog product analytics | OPEN | No commit/PR evidence. |
| 76 | Proper fix: move modules main imports | LIKELY DONE | `326dd0ab` extracted contracts; `d3354e51` mitigated the packaged crash; full move unproven. |
| 79 | SELF-LEARNING loop like Hermes | LIKELY DONE | PR #28 merged Learning ledger/review/page; curator and auto-skill patching remain unproven. |
| 80 | LIVE browser/computer use | OPEN | Browser work landed, but live Cua/browser-use install and owner grants are still unproven. |
| 81 | research-doc follow-ups | OPEN | Research-doc feature landed (`b663afad`), but the listed follow-ups are not clearly fixed. |
| 82 | tasks-run follow-ups | OPEN | Tasks work landed, but no evidence for all five listed follow-ups. |
| 83 | BUG office-check-2 doc.read after doc.open | OPEN | `0877b814` was reverted by `1edf483f`; bug remains. |
| 84 | First-try rejections still open | LIKELY DONE | `611794f0` and `ad288f25` improve command input errors; priority-field case unproven. |
| 85 | Calendar polish | LIKELY DONE | `d8405b99` fixed calendar timing; PR #45 is open for docked Calendar polish, not merged. |
| 86 | office-export check UNFINISHED | LIKELY DONE | `e6228867` fixed Office exports; report exists; eval/hand checks unproven. |
| 87 | BUG files-check global revision | LIKELY DONE | `59ed4b45` stops Files view reads voiding approvals; cramped PDF panel part unproven. |
| 88 | USE CASE watch Tibo's X account | OPEN | No commit/PR evidence for the scheduled X watch and phone notification flow. |
| 90 | OWNER DECISIONS pending | STALE | Old decision bundle; Design/designrec was removed (`0de810a1`) and temp worktrees/PIDs are superseded. |
| 91 | Workflow: Codex plans, owner approves | STALE | Procedural note superseded by later Codex-first workflow and Oxlint/tsrs section. |
| 92 | BUG app-wide downloads/plugin toggle approval | LIKELY DONE | `59ed4b45`, `80ddae64`, `99e96c81`, `2d9512d7` address approvals/downloads; full audit unproven. |
| 93 | QUEUED feature-slicing re-architecture | LIKELY DONE | Feature workspaces and packages exist across the tree after the 2026-12-06 refactor; exact plan completion unproven. |
| 94 | PDF follow-ups: find_text OCR fallback | DONE | PR #26 merged; `6b3ce883` adds OCR fallback, page_image, rotate and reorder. |
| 95 | Auto-plugins leftovers | LIKELY DONE | Auto-plugin work landed (`c522f72c`, `bbedc570`, `d5c0040d`); exact leftovers unproven. |
| 96 | BUG pdfs-page-2 refresh loop | LIKELY DONE | `a96f975a` stops repeated sidebar preference reads; exact 10–20×/s loop unproven. |
| 97 | PDFs follow-ups owner | LIKELY DONE | PR #13, #14 and #16 delivered much signing work; PR #36 remains open for remaining signing cases. |
| 98 | Architecture: feature slicing | DUPLICATE | Same work as line 93. |
| 99 | AI-gap fixes | LIKELY DONE | `611794f0` and `ad288f25` improved command errors; G1–G4 batches unproven. |
| 100 | QUEUED AI-assisted signing | LIKELY DONE | PR #36 is open on signed/flat/invalid-date signing; not merged, so completion unproven. |
| 101 | EVAL BUGS | LIKELY DONE | `a42bfa96` added evals and later fixes landed; all nine listed bugs unproven. |
| 102 | QUEUED modals vs AI control | OPEN | No commit/PR evidence for the modal-to-command audit. |
| 104 | Architecture fix pass | LIKELY DONE | Large refactor and feature extraction landed; exact architecture verdict unproven. |
| 105 | Owner direction: legal docs, bookkeeping | OPEN | No evidence; direction only. |
| 106 | NEXT agent slot Docs redesign | OPEN | No clear commit/PR evidence for the Google-Docs-style redesign. |
| 107 | QUEUED ai-stress unfixed bugs | LIKELY DONE | Several related fixes landed (`58676bc8`, `1a500478`, `d8405b99`); all ranked bugs unproven. |
| 108 | QUEUED design-recreate leftovers | STALE | Design page was removed by `0de810a1`; work moved to Sanaa Studio. |
| 109 | QUEUED tool-errors leftovers | LIKELY DONE | `4f2e5564` added `plugin.list`; `b180ea4e` improved tool rows; final reruns unproven. |
| 111 | SENT 12-08 readable URLs | LIKELY DONE | `254b1aa3`, `af94b00c`, `4b1f5eb1` extend readable slugs; dropping `#` unproven. |
| 112 | Jini 0.7.5 upgrade | STALE | Superseded by 0.7.8/0.7.12 upgrades; PR #24 and `d735424a` moved to 0.7.12. |
| 113 | QUEUED AI evals from 48 stress cases | LIKELY DONE | `a42bfa96` added repeatable evals; exact flags and judge coverage unproven. |
| 114 | QUEUED OSS adoption | LIKELY DONE | Packages now include sortable-nav, pdf, sheets, scheduler, editor; full audit list unproven. |
| 115 | Cua NOT downloaded yet | DUPLICATE | Same live computer-use gap as line 80. |
| 116 | Higgsfield sign-in test | OPEN | Code exists (`7d114ed4`), but owner sign-in test is not evidenced. |
| 118 | TODO LATER finish translations | DUPLICATE | Same translation work as line 134. |
| 119 | Antigravity schedules are text-only | OPEN | No evidence Jini run-scoped MCP arrived for Antigravity schedules. |
| 120 | Live checks not done yet | OPEN | Packaged app was fixed (`d3354e51`), but browser-use install and Cua checks remain. |
| 121 | Chat: history panel cut off | LIKELY DONE | `50cc1196`, `36c69af5`, `d3833a91`, `7678c610` address chat history layout; exact edge case unproven. |
| 122 | UI polish | LIKELY DONE | Many UI passes landed; full Tovu-level polish unproven. |
| 123 | Top-100 / Hermes coverage tracker | DUPLICATE | Same tracker as line 142. |
| 124 | Plugins: per-user overlays | LIKELY DONE | Plugin layers and install work landed (`04becb9c`, `1d16ed4b`); uninstall/conflict flags unproven. |
| 125 | Real-tasks stress run | DONE | `a19ddc46` records real-task hand-checks; `development/real-tasks-2026-12-01.md` is in the tree. |
| 126 | Owner questions: create the tag? | DUPLICATE | Same questions as lines 212–215. |
| 127 | Not now: observability like Tovu | STALE | Superseded by local traces PR #29 and reporter work (`91f3f0ff`, `440337a7`). |
| 131 | Replace each exact exception in tool-coverage allowlist | LIKELY DONE | PR #42 is open to close the checklist; not merged, so completion unproven. |
| 133 | On hold until Codex credits return | STALE | Superseded by many Codex jobs after Dec 8; subitems are tracked separately. |
| 134 | TODO LATER finish the 20 translations | OPEN | No evidence the 20 remaining translations were completed. |
| 135 | Stray dev server PID 9536 | STALE | Old keycards PID; no current process evidence, and keycards work landed (`9446c72d`, `342e4caa`). |
| 136 | Local main had 2 stray i18n commits | STALE | Historical local cleanup already described as saved/reset; branch is not in the current tree. |
| 137 | ACTION MODES follow-up | LIKELY DONE | Action-modes code and browser providers landed (`6565e82e`); lazy-start details unproven. |
| 138 | Browser provider interface + browser-use | LIKELY DONE | `3e827497`, `6565e82e` added browser modes/providers; isolated browser-use backend unproven. |
| 139 | After wave3a verify scheduled + phone runs | LIKELY DONE | `80ddae64`, `a0502a25`, `832e7bbd`, `d22b2507` cover run scopes; all plugin tools unproven. |
| 140 | TRANSLATIONS into Tovu's 22 languages | DUPLICATE | Same translation work as line 134. |
| 141 | Hermes gaps not started | LIKELY DONE | Channel plugins and phone tasks landed (`c719d12c`, `2c9db06f`, `d22b2507`); always-on remote host unproven. |
| 142 | Top-100 / Hermes coverage tracker | OPEN | No evidence the living tracker was completed. |
| 143 | Owner wants as much as possible in CLOUD | OPEN | Codex Cloud setup exists (`9e69055d`), but this is an open direction, not a delivered item. |
| 145 | Hermes messaging | LIKELY DONE | Channel plugins and `message-send` exist; approval-specific Hermes semantics unproven. |
| 148 | Right-hand chat history panel cut off | DUPLICATE | Same as line 121. |
| 149 | Chats saved? Verify persistence | DONE | `9946e662` persists chat in SQLite; `7678c610` adds Past chats list/search. |
| 150 | OpenCode defaults to Beam Free | OPEN | No commit/PR evidence for changing the default model. |
| 151 | Engine picker: only engines owner uses | LIKELY DONE | `7678c610` shares the engine allowlist; `36ce3748` caches agent inventory; exact picker set unproven. |
| 152 | OpenCode reply slow | OPEN | No evidence. |
| 155 | A placed signing field can't be deleted | LIKELY DONE | `b176f303` covers `pdf.undo_remove_field`; the exact ×/Delete-key UI unproven. |
| 156 | PDF download: save dialog gets only file name | LIKELY DONE | `2d9512d7` fixes PDF signing/download workflows; exact Downloads default/reveal unproven. |
| 157 | Chat download asked owner to confirm twice | LIKELY DONE | `2d9512d7` shares destination receipts; `80ddae64` batches approvals; exact double prompt unproven. |
| 158 | TOP: AI fill_and_sign failed 3× | LIKELY DONE | `ad288f25` explains caller-fixable failures; PR #36 is open on invalid dates; not merged. |
| 159 | Date boxes must accept any clear date | LIKELY DONE | PR #36 is open for invalid dates; merged evidence is incomplete. |
| 160 | Filled text sits off the blank lines | LIKELY DONE | `af0f0f33` keeps marks clear of labels; `bd60d7d3` records placement cause; exact baseline tolerance unproven. |
| 161 | Signed copies get an extra last page | DONE | `54d4b1f6` makes the certificate page off by default. |
| 162 | Scheduled jobs get NO browser | LIKELY DONE | `80ddae64` scopes browser access to work runs; PR #43 is open for per-job access, not merged. |
| 163 | Batch approvals into ONE card | LIKELY DONE | `80ddae64`, `ec2dac74` and PR #16 built batched approval cards; AINSEP chat grant unproven. |
| 164 | The AI must fill EVERYTHING except signature | LIKELY DONE | PR #13/#16 delivered AI fill/sign; PR #36 remains open for flat/invalid cases. |
| 165 | The signing draft changed is also thrown | LIKELY DONE | PR #36 is open on already-signed PDFs; not merged. |
| 166 | Approval cards expire after 2 min | LIKELY DONE | PR #39 is open to recover expired chat approvals; not merged. |
| 167 | First-time signing on a flat PDF dead-ends | LIKELY DONE | PR #36 is open on first-time flat signing; not merged. |
| 168 | A bad date is silently replaced | LIKELY DONE | PR #36 is open on invalid dates; not merged. |
| 169 | Viewer back arrow always goes to Folders | STALE | `b6faa486` removed the back arrow next to the file name; Folders tab is the way back. |
| 172 | Two PDF test sets | LIKELY DONE | `645d9909` added the PDF sign runner; `development/pdf-tests` exists; manual journey unproven. |
| 175 | Fields / Signers / Sign panel takes half width | LIKELY DONE | `276ce379` declutters the signing panel; exact collapsible rail and screenshots unproven. |
| 176 | The AI can't fill placed Text/Date fields | LIKELY DONE | `6022fc9b`, `9d715b96` and PR #13/#16 improved filling; exact new command unproven. |
| 177 | The PDF Viewer shows one page at a time | DONE | `6022fc9b` unifies PDF viewing; PR #13 adds continuous scroll. |
| 178 | PDF form fields show internal names | LIKELY DONE | `9d715b96` presents readable fields; `276ce379` declutters dialogs; exact two-panel case unproven. |
| 179 | Signing field handles overlap | LIKELY DONE | PR #16 and `af0f0f33` address placement; exact resize/move behavior unproven. |
| 181 | Startup tool check | LIKELY DONE | `eb4ae723` checks startup budget; `adc0c680` adds 0.7.12 export; `surface.listUnavailableTools` gate unproven. |
| 182 | pdf.open rejects a just-saved signed copy | OPEN | No merged commit/PR evidence. |
| 186 | NOW: done-or-not goals | DONE | PR #27 merged Goals with checks and tries budget (`18d354bf`). |
| 190 | NOW: subagent guidance in how-DoItForMe-works | OPEN | No evidence. |
| 191 | LATER: Kanban work queue | OPEN | No evidence. |
| 192 | LATER: more messaging apps | DONE | Channel plugins for Slack/Discord/Signal/email/Telegram landed (`c719d12c`, `d1f61877`). |
| 193 | Rolling backups | LIKELY DONE | PR #44 is open for rolling backups; backups exist (`6dc0f22f`); retention not merged. |
| 194 | AI reads cleaned-up causes of recent errors | LIKELY DONE | PR #29 and `0f96f1d6` added local traces; AI read tool and Settings toggle unproven. |
| 199 | Merge fix job + browser mode into main | DONE | `3e827497` added authenticated browser mode; providers followed. |
| 200 | Real-tasks stress run (Codex) | DUPLICATE | Same as line 125. |
| 201 | Codex Cloud: push codex/integrate | OPEN | Codex Cloud setup exists (`9e69055d`), but this branch/test run is not evidenced. |
| 204 | Codex visual check of Tovu | OPEN | No evidence. |
| 205 | Nav: one Library link | LIKELY DONE | Library browsing was unified (`62e0869a`, `c58616a3`); exact nav restructure unproven. |
| 206 | Top bar: too many icons | OPEN | Top bar gained back/forward/reload (`34e5dddf`); no trim delivered. |
| 207 | Notes editor toolbar | LIKELY DONE | `b85c4dcd`, `78ef9e4a` and `packages/editor` Tiptap UI improved it; exact toolbar design unproven. |
| 208 | Floating ✦ button overlaps content | LIKELY DONE | `87250474`, `f7d40250` moved assistant controls; exact FAB overlap unproven. |
| 209 | General visual pass | LIKELY DONE | Many UI passes landed; full Tovu-level pass unproven. |
| 212 | Create the tag | OPEN | No evidence. |
| 213 | Work and Tasks: separate nav sections | DONE | PR #21 / `aa806c47` replaced Inbox with Needs you and put Tasks first. |
| 214 | Wire AI-Dev-Shop into CLAUDE.md | OPEN | No evidence. |
| 215 | Build the Hermes desktop app | OPEN | No evidence. |
| 216 | Memory summary: a list of saved memories | LIKELY DONE | PR #21 and `f5a38a7e` improved Memory UI/proposals; exact summary layout unproven. |
| 217 | Remember … save straight away | LIKELY DONE | PR #28 and `f5a38a7e` changed memory auto-apply/proposal behavior; exact immediate-save UX unproven. |
| 218 | New schedule editor: default to Once | DONE | `c2ff123c` lets prompt runs use once and offers Once in the editor. |
| 219 | Task runs + external MCP writes | OPEN | `a0502a25` keeps task types with read-only external tools read-only; the owner question is unresolved. |
| 220 | Click-through tests to Codex Cloud | OPEN | No evidence. |
| 221 | Stop builder2's leftover dev server | STALE | Old PID/port; no current process evidence. |
| 229 | Port closed PR #12's approval-interruption fix | OPEN | PR #12 is closed; code location exists, but no merged port. PR #39 is open on expiry. |
| 230 | Eval scenarios name commands that no longer exist | LIKELY DONE | `b2b0fbb8` regenerated coverage; `9411406b` fixed eval sources; full rename sweep unproven. |
| 231 | Approval cards expire after about 100 s | DUPLICATE | Same approval-expiry work as line 166. |
| 232 | Goals: goal row says Working on it | OPEN | No evidence. |
| 233 | Goals: goal.resume asks approval first | OPEN | No evidence. |
| 234 | Learning: undoing an entry edited later | DUPLICATE | Same as line 275. |
| 237 | Observability + error handling like Tovu | LIKELY DONE | PR #29, `91f3f0ff`, `440337a7` added traces/reporter/recovery; telemetry/export unproven. |
| 238 | Generic tool set | OPEN | Broad goal; no evidence it is complete. |
| 239 | Top-20 gaps from use-cases research | OPEN | No evidence. |
| 240 | Plugin layers: per-user overlays | LIKELY DONE | `04becb9c`, `1d16ed4b` and the layers adapter landed; conflict flags unproven. |
| 241 | Plugin uninstall, GitHub card, ffmpeg tools | LIKELY DONE | FFmpeg plugin was retired (`acd9c778`); uninstall/GitHub/Tavily not clearly evidenced. |
| 242 | Codex/OpenCode word-by-word streaming | OPEN | No evidence; item says it needs Jini. |
| 243 | i18n | LIKELY DONE | `4030235b` localized English/Spanish; full 22-language i18n unproven. |
| 244 | Send Jini requests from overnight modules | OPEN | No evidence. |
| 245 | AINSEP in Chrome: own private repo | LIKELY DONE | AINSEP-first landed (PR #5); `apps/chrome-extension` exists; private-repo status unproven. |
| 246 | LOW PRIORITY password manager | LIKELY DONE | Website logins landed (`7dbc98f2`) with vault support; KeePass decision unproven. |
| 247 | TONIGHT: Codex Cloud refactor | STALE | Dated overnight task; superseded by the refactor-finish waves and feature extraction. |
| 248 | Dec 5, 8 PM: check Jini software-engineering plugin | STALE | Dated reminder; superseded by later Jini upgrades and refactor work. |
| 251 | FFmpeg split | DONE | `acd9c778` retired the FFmpeg Transcode agent plugin. |
| 252 | Jini 0.7.8 is on npm | STALE | Superseded by 0.7.12 (PR #24, `d735424a`). |
| 253 | Morning Dec 7: Opus sweep | STALE | Dated task; later sweep/refactor reports supersede it. |
| 257 | Replace the 214 placeholder usageNotes | LIKELY DONE | PR #41 is open to replace usage placeholders; not merged. |
| 261 | Phase 1: check:quick | DONE | PR #19 merged Oxlint + tsrs changed-file checks (`98d12cee`, `0c1b5b73`). |
| 262 | Phase 1b: check:quick misses guards | OPEN | No evidence guard checks run on changed files. |
| 263 | Phase 2: CI replace tsc with tsrs | OPEN | No evidence full tsrs migration landed. |
| 267 | Gate agentNeedsPerson on caller.actor | LIKELY DONE | `99e96c81` added `agentNeedsPerson`; PR #37 is open for cross-transport enforcement, not merged. |
| 268 | Reject handlesApproval combined with agentNeedsPerson | OPEN | No evidence. |
| 269 | Derive a one-line note in tool catalog | OPEN | No evidence. |
| 270 | Record approval decision on operation | OPEN | No evidence. |
| 271 | Move drafts.ts and goal.resume off fake external | OPEN | No evidence. |
| 272 | Behavior tests: agent call waits for card | LIKELY DONE | `99e96c81` changed approval behavior; PR #37 is open; exact behavior tests unproven. |
| 275 | Undoing a learning row edited later | OPEN | No evidence. |
| 276 | Cut from job A | OPEN | No evidence. |
| 277 | Move per-domain routing hints | OPEN | No evidence. |

## Summary

Counts over 171 open items:

- **DONE:** 16
- **LIKELY DONE:** 73
- **STALE:** 15
- **DUPLICATE:** 10
- **OPEN:** 57

### 15 highest-impact OPEN items

1. **Line 14** — Demo reliability: demos still fail in front of interviewers.
2. **Line 9** — Middle content column wastes horizontal space on detail pages.
3. **Line 10** — Page padding is still inconsistent across the app.
4. **Line 83** — `doc.read` after `doc.open` bug remains after the fix was reverted.
5. **Line 80** — Live browser/computer use has not been installed and tested for real.
6. **Line 88** — Scheduled X-account watch and phone notification use case is unbuilt.
7. **Line 102** — Modal actions still lack a full registry-command audit.
8. **Line 134** — Twenty translations remain incomplete.
9. **Line 182** — `pdf.open` rejects a just-saved signed copy.
10. **Line 206** — Top bar still has too many icons.
11. **Line 219** — Task-run external MCP write policy is unresolved.
12. **Line 232** — Goals can show “Working on it” when no try is running.
13. **Line 233** — Goal resume asks for approval before checking blocked/exhausted.
14. **Line 242** — Codex/OpenCode word-by-word streaming is still missing.
15. **Line 268** — `handlesApproval` plus `agentNeedsPerson` can bypass the approval check.