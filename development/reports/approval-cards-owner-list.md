# Approval-card audit

Base examined: `origin/main` at `d49b6c787495383f57d9f66cc06ff55767b768b1`. The superseded browser branch was outside the comparison. Checked Jini’s capability index, devops capability table, and the pinned 0.7.57 exports before editing. External MCP uses `classifyPersonalToolCall`, and cards use `toolApprovalConfirmation`.

| Action | Asked before | Asks now | Where |
| --- | --- | --- | --- |
| AINSEP click on a visible spend, delete, send, or publish control | Yes | Yes, with the readable target | AINSEP catalog and chat adapter |
| AINSEP click on an ordinary or unnamed control, typing, keys, scripts, WebMCP, or download | Generally yes | No app-imposed card. Live companion clients that advertise these calls as destructive can still show a Jini-required card. | AINSEP catalog and Jini federation |
| AINSEP navigation and page reads | No app-imposed card | No app-imposed card | AINSEP catalog |
| Newly advertised browser tool | Yes unless listed in a fixed exemption | Only if its target visibly matches the owner’s list | AINSEP catalog |
| Scheduled browser use | Existing grant | Existing grant | AINSEP access policy and browser-tab host |
| Explicit browser review | Broad guidance; live AINSEP and built-in Playwright were ineligible | Interactive paths can explicitly request a card for the four actions, including before a script | Browser-tab host and bilingual guides |
| Supported website form POST | Yes | Yes, to send the staged fields | Browser-tab host |
| External MCP ordinary writes | Registry write-risk approval or blanket host approval, depending on path | No blanket write card; the Jini classifier and package requirements still apply | integration.call and external MCP adapters |
| External MCP spend, send, post, delete, and Library attachments | Yes | Yes | Integration classification, Jini federation, file dispatch |
| Change computer driver | Yes in chat | No; the existing new-driver validation and active-session stop still apply | computer.set_provider |
| Download a Library file to local Downloads | Yes in chat | No; the desktop requirement and safe save behavior still apply | files.download |
| Save OCR results to a new spreadsheet | Yes in chat | No; the review ID and correction checks still apply | file.saveExtraction |
| Browser and workspace batch guidance | Suggested review for broader steps, including downloads | Guides request the four actions. The explicit workspace review tool still supports existing plans. | Browser prompts, Computer & browser agents, Do It For Me playbook, chat.reviewActions |
| Host authorization for a new action-mode target, Chrome tab sharing or clipboard disclosure | Yes | Yes; existing access and private-data gates remain | Action-mode router, browser-tab host, clipboard approval |
| Scoped plugin control | First use, or per request in background modes | Existing scope and approvals remain after automatic review rejected the proposed change | scoped-controls.ts |
| Provider access, installation, permission changes and secret entry | Consent or entry where supported | Existing access controls and forms remain | Settings, integration and skill commands, credential brokers |
| Paid media, notification delivery, sending, Trash or permanent deletion, and backup replacement | Confirmation where the operation commits this effect | Existing effect-specific gates remain | Plugin media actions, messaging, notifications, Trash, backups |
| Schedules, watches, affirmative workflow decisions, PDF signature/save, file organization/import and view or skill updates | Some paths ask via command metadata or delegated flows | Additional app-owned cards remain; these paths need a follow-up audit and edits | Command registry, task and schedule tools, PDF tools, files, templates and skills |
| Desktop clicking restricted by Jini | Jini refused some controls and exposed no card | Same refusal; opening a desktop session does not independently card every input | @jini-ai/computer-use policy |
| Package federation and personal CLI approval conditions | Jini can require its own approval even if host policy returns none | Same package minimum | @jini-ai/mcp federation and personal tool gate |

## Follow-up boundaries

- **JINI GAP:** Export the three computer-use approval term lists for browser hosts.
- The live AINSEP companion marks every advertised write as destructive. Its annotation is independent of the visible target, and the installed Jini host policy cannot override it. Automatic review rejected clearing those annotations because that would bypass the package minimum. The host change alone therefore may leave ordinary-write cards in live AINSEP. [AINSEP tool annotations](https://github.com/AINSEP/ainsep-in-browsers/blob/main/src/protocol/tool-schemas.js)
- **JINI GAP:** Allow hosts to configure the federation/personal-tool approval minimum for their trust surface. Installed Jini keeps its own gates for some privacy, settings, and instructions operations, destructive annotations, and opaque generic actions. The host policy can add to this minimum.
- **JINI GAP:** Expose a supported desktop computer-use review port instead of refusing protected clicks that need approval.
- Automatic review rejected replacing the scoped-plugin first-use/background policy because it may affect grant semantics. It also rejected a broad full-browser-access shortcut in the explicit review command. The patch uses interactive explicit review and keeps the existing scheduled paths.
- The task limits the shared desktop browser policy edit to the `review` line. The provider-specific and fixture strings there still contain broader guidance and need the coordinated edit.
- Batch review retains its existing explicit approval feature. Its guidance now limits suggested use to actions on the owner’s list.

The browser guide now tells the assistant to open pages, images, and videos, inspect screenshots, and step through or seek to video frames without waiting for a separate instruction. It describes visual inspection.

## Verification

- Focused browser, scheduled-access, driver, download, and external-card tests: 30 passed.
- Full PR workflow checks and environment constraints are recorded in the draft PR.

## Browser approval follow-up

The draft's target lookup previously recorded only snapshot elements and inspected only the outer call. Current main uses a general confirmation for these writes. The draft now records refs from find matches and associates element metadata with the inspected ref. It checks each batch step and includes the matching targets on a single card. The focused tests cover Delete and Pay after reads, a mixed batch with Pay, Delete and Send, and ordinary clicks and typing. All 18 focused browser tests and the pre-push quick check passed.

The companion can still advertise ordinary writes as destructive, which requires a Jini confirmation. Current main also conflicts with the draft in `desktop-browser-policy.ts`. The current-main ratchets require an integrated base. The React hook ratchet, coverage allowlist and repository guards passed against the draft's existing branch point.

## Main merge and Jini 0.7.59 verification

Integrated main at `2a47d46d`, which includes PR #376 and pins Jini 0.7.59. The browser policy keeps the draft's four approval categories and main's screenshot, video-frame, and unavailable-browser guidance. The published personal-tool classifier still distinguishes ordinary writes and reads from spends, sends, posts, and deletes. The installed computer-use policy continues to supply protected-screen and target checks. The app's computer-use adapters match main. No package compatibility edits were needed.

| Pull request step | Cloud result |
| --- | --- |
| Checkout, Node 24, pinned pnpm, frozen workspace install | Passed. The package store was local. GitHub Actions cache restore and save are hosted-only. |
| Install headless system dependencies | Failed because the Cloud user lacks privileged apt access. |
| Install pinned Playwright Chromium | Failed because the download domain returned HTTP 403. |
| Install FFmpeg | The install command failed because sudo is unavailable. FFmpeg was already installed. |
| Gates and guard fixtures | Passed. |
| Tool coverage | The exact CI command failed because `xvfb-run` is missing. The documented headless fallback passed with coverage for all 563 executable tools and zero gate failures. |
| Upload tool coverage diagnostics | Reports were generated locally. GitHub Actions artifact upload runs on a hosted job. |
| Full test suite | 1,983 passed. All 14 failures were missing Playwright executables. Nine passed on supported system Chromium rechecks. Five desktop layout tests still need the pinned browser. |
| Focused tests and pre-push quick check | 70 focused tests passed. The pre-push check passed. |
