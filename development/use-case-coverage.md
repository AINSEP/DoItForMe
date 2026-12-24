# Use-case coverage

Code: commit `b71cd467` (2026-12-22). Table written 2026-12-22; the phone row was corrected from the code on 2026-12-23. No tests or app runs were made for it; "works" rests on recorded runs, many from 2026-12-01 to 12-11, before later refactors.

| State | Comparison list (103) | Ranked use cases (10 visible) | All |
|---|---|---|---|
| works | 18 | 6 | 24 |
| built, not proven | 38 | 1 | 39 |
| partly | 24 | 3 | 27 |
| missing | 23 | 0 | 23 |
| total | 103 | 10 | 113 |

Where listed: `H n` is row n of `docs/research/hermes-what-people-love.md`; `R n` is rank n in the "Ten ranked use cases" section of `development/real-tasks-2026-12-01.md`. The full top-100 list was not available to this audit. Some development reports cited are local notes that are not in the repository.

## Memory and continuity

| Use case | Listed | State | Evidence | What is missing |
|---|---|---|---|---|
| Editable facts and preferences across sessions | H 1 | works | development/real-tasks-2026-12-01.md task 9 (saved, recalled in a new chat); development/learning-report-2026-12-10.md | Edit path not separately recorded |
| Automatic capture of facts after a turn | H 15 | built, not proven | apps/desktop/src/main/composition/slices/learning.ts; development/learning-report-2026-12-10.md | Recorded check used an explicit "remember that" |
| External memory providers (Honcho and others) | H 17 | missing | no code found (features/) | Provider port |
| Store learned notes in Obsidian | H 18 | missing | no code found (features/) | Export or vault adapter |
| Short, bounded always-on memory | H 33 | partly | features/chat/src/adapters/memory.ts | No size bound confirmed in this audit |
| Recall a past conversation on demand | H 51 | built, not proven | features/chat/src/adapters/chat-search.ts | No recorded end-to-end recall |
| Resume named conversations | H 52 | built, not proven | features/chat/src/adapters/chat-session.ts; development/real-tasks-2026-12-01.md task 19 (reload) | Resume-by-name not recorded |
| Review or reject proposed memory edits | H 53 | works | development/evals/ (demo-script-memory-reject, memory-accept passes) | Some memory-forget and conflict cases failed on 12-10 |

## Skills and self-improvement

| Use case | Listed | State | Evidence | What is missing |
|---|---|---|---|---|
| Turn a successful workflow into a reusable skill | H 2 | built, not proven | features/extensions/src/tools/plugins/skill-create-command.ts and test (test exists) | No recorded pass |
| Improve a skill after a correction | H 16 | built, not proven | features/learning/src/adapters/skill-changes.ts | No recorded pass |
| Bundled starter skills | H 34 | built, not proven | plugins/agent/ | No recorded starter-skill job |
| One slash command for a bundle of skills | H 54 | missing | no code found (chat UI) | Bundles |
| Approve skill edits before they land | H 55 | built, not proven | features/learning/src/adapters/changes.ts | No recorded pass |
| Curator that archives old skills and reviews overlaps | H 56 | missing | packages/contracts/src/learning.ts:4 (kind declared; no producer found) | The curator job itself |
| Readable, portable SKILL.md playbooks | H 78 | built, not proven | features/extensions/src/adapters/skills/package.ts | Export to another app not exercised |
| Progressive skill loading | H 79 | built, not proven | plugins/agent/*/skills/ | Loading behaviour not measured |
| Curator report and backups | H 80 | partly | features/learning/src/react/LearningDetail.tsx (history and undo) | No curator report |
| Install skills from more than one registry | H 81 | built, not proven | features/extensions/src/react/SkillImport.tsx; plugins/agent/ | No recorded install from a second registry |
| New skills appear in active chats | H 82 | partly | features/chat/src/react/use-agent-plugin-exclusions.ts | Mid-chat pickup not shown |

## Setup, customization, community

| Use case | Listed | State | Evidence | What is missing |
|---|---|---|---|---|
| Guided quick setup | H 3 | built, not proven | features/admin/src/react/SetupWizard.tsx; wave reports (page load only) | No recorded first-run to first result |
| Self-host on a server or container | H 6 | missing | no code found (no container files); research doc says skip | Skipped by decision |
| Fewer restarts and easy recovery | H 13 | partly | apps/desktop/src/main/background-login.ts | No recovery proof |
| Import persona and state from OpenClaw | H 22 | missing | no code found (features/) | Importer with dry run |
| Backups to move or recover the assistant | H 23 | built, not proven | features/admin/src/adapters/backups/service.ts and tests (test exists) | No recorded restore of a real profile |
| Editable persona (SOUL.md) | H 69 | missing | no code found (features/) | Coming from the shared platform as custom instructions |
| Public source and visible release history | H 70 | partly | README.md (says not ready) | No license file or release notes at the root |
| Community builders ship opt-in extensions | H 71 | partly | features/extensions/ (plugin install) | No contributor example or guide found |

## Scheduling and automation

| Use case | Listed | State | Evidence | What is missing |
|---|---|---|---|---|
| Ask in plain English for a recurring job | H 4 | works | development/real-tasks-2026-12-01.md task 6 (proposed, confirmed, run now, notification) | Job search itself was partial (one feed) |
| Send scheduled output where it will be seen | H 7 | works | development/real-tasks-2026-12-01.md task 6 (in-app notification) | Channel delivery of a scheduled run not recorded |
| Run a script without a model call | H 10 | built, not proven | features/tasks/src/tools/schedules.ts | No recorded run |
| Run the agent only when a check warrants it | H 57 | built, not proven | apps/desktop/src/main/commands/command-examples.ts (watch.*) | No recorded run |
| Proactive heartbeat checks | H 58 | missing | no code found (no heartbeat job) | Opt-in periodic check-in |
| One-shot, interval and cron schedules | H 83 | built, not proven | features/tasks/src/adapters/schedule/service.ts and tests (test exists) | Each timing kind not recorded end to end |
| See missed or reclaimed runs after sleep | H 84 | built, not proven | packages/scheduler/src/admission.ts:52; packages/scheduler/src/sqlite.ts:66 | Never exercised through sleep |
| Retry delivery without rerunning the job | H 85 | built, not proven | apps/desktop/src/main/commands/command-examples.ts (schedule.retryDelivery) | No recorded failed-then-retried delivery |
| Ready-made automation blueprints | H 86 | built, not proven | features/tasks/src/adapters/schedule/recipes/builtin.ts; development/codex-jobs/job-recipes-1209-report.md (28 tests) | No live chat or browser check |
| Run a recurring job on demand | H 87 | works | development/handcheck-2026-12-01.md (created, ran, verified, paused); development/real-tasks-2026-12-01.md task 6 | - |

## Messaging and remote use

| Use case | Listed | State | Evidence | What is missing |
|---|---|---|---|---|
| Telegram chat, updates and approvals | H 5 | built, not proven | plugins/agent/telegram; features/messaging-notify/test/messaging.test.mjs | Only the settings page was loaded by hand |
| Use the same assistant from a phone | H 8 | built, not proven | Messages from a paired Telegram or WhatsApp account start phone runs (features/messaging-notify/src/adapters/messaging.ts; features/chat/src/adapters/phone-chat.ts; plugin.json `phoneTasks`), tested with a fake Telegram server in development/tool-coverage/behavior-phone.test.mjs | No recorded run from a real phone. There is no phone app, and the desktop must be running |
| Voice input | H 25 | built, not proven | apps/desktop/src/main/audio.ts; features/chat/src/testing/voice.test.ts (test exists) | No recorded spoken task |
| Slack as a teammate surface | H 35 | built, not proven | plugins/agent/slack | No live workspace run |
| WhatsApp | H 36 | built, not proven | plugins/agent/whatsapp | No live run (research doc says skip) |
| Discord threads keep work separate | H 59 | partly | plugins/agent/discord | Thread-per-task not shown |
| Private Matrix | H 60 | missing | no code found (plugins/agent/) | Skipped by decision |
| Teams | H 72 | missing | no code found (plugins/agent/) | Skipped by decision |
| Replies read aloud | H 88 | built, not proven | apps/desktop/src/main/audio.ts (synthesize); plugins/agent/openai-voice | No recorded playback |
| Run a task from an incoming web event | H 89 | missing | features/messaging-notify/src/adapters/messaging-webhook.ts (channel messages only) | Signed trigger for tasks |

## Models and cost

| Use case | Listed | State | Evidence | What is missing |
|---|---|---|---|---|
| Local models | H 9 | partly | features/chat/src/adapters/desktop-agent-inventory.ts (OpenCode models) | No local-model run recorded |
| Cheap model for commodity work | H 11 | partly | features/chat/src/adapters/desktop-agent-selection.ts (manual choice) | No automatic routing for chat work |
| Choose among providers, no single vendor | H 26 | works | development/handcheck-2026-12-01.md (Codex, Claude Code, Gemini all replied) | Via local agent apps; direct API keys not recorded |
| Different model for auxiliary jobs | H 27 | built, not proven | apps/desktop/src/main/composition/slices/learning.ts (review model) | Only the learning review; no recorded proof of which model ran |
| Reuse a Codex sign-in | H 37 | works | development/handcheck-2026-12-01.md (Codex CLI replied) | - |
| Change model or engine mid-chat | H 38 | works | development/evals/ (cross-engine-handoff pass) | Also has failed runs |
| Fallback provider when the main one fails | H 39 | missing | no code found (no engine fallback) | User-approved fallback |
| Stable prompt prefixes for cache reuse | H 40 | partly | apps/desktop/src/main/chat-ipc.ts (session resume) | Cache reuse not measured |
| Low idle memory | H 41 | partly | features/admin/src/react/MemoryUsage.tsx | No idle measurement |
| Credential pooling for quotas | H 90 | missing | research doc says skip | Skipped by decision |
| Keep working when a chat gets long | H 91 | built, not proven | development/real-tasks-2026-12-01.md task 19 (22 turns in browser passed; desktop had 2 failures) | No test long enough to need compaction |
| Show usage and estimated cost | H 92 | partly | features/tasks/src/react/schedule/panels.tsx:168 (tokens); features/chat/src/react/ChatPanel.tsx:156 (usage line off) | No chat usage, totals or cost |

## Tools and getting work done

| Use case | Listed | State | Evidence | What is missing |
|---|---|---|---|---|
| Follow through on a well-specified task | H 12 | partly | local note, not in the repo (11 of 29 passed) | Reliability on hard tasks |
| Screenshot or photo as input | H 19 | works | development/handcheck-2026-12-01.md (screenshot vision); development/real-tasks-2026-12-01.md task 2 | - |
| Connect your own services with MCP | H 42 | works | development/real-tasks-2026-12-01.md task 15 | - |
| Web search with pluggable providers | H 43 | built, not proven | plugins/agent/web-search/providers.mjs | Provider switch not exercised |
| Browser state survives a model failure | H 44 | partly | apps/desktop/src/main/background-browser.ts | No recovery proof |
| Read files and extract text | H 45 | works | development/handcheck-2026-12-01.md (DOCX, CSV, XLSX, PDF) | - |
| Limit the tools each task sees | H 46 | works | local note, not in the repo (scoped tools pass) | - |
| Visible checklist for multi-step work | H 47 | missing | no code found (none found in features/chat/src/react; shared chat UI not checked) | Live step list in chat |
| Find tools on demand | H 61 | built, not proven | apps/desktop/src/main/desktop-agent-turn-policy.ts:259; development/tool-coverage/behavior-search-ranking.test.mjs | Test exists |
| Small tool workflows without a model call per step | H 93 | partly | features/tasks/src/tools/schedules.ts (model-free jobs) | No general workflow runner |
| Structured clarification instead of guessing | H 94 | built, not proven | apps/desktop/src/main/desktop-ask-choice.ts and test (test exists) | No recorded pass naming the choice card |
| Review and undo file changes | H 95 | partly | development/evals/ (trash-restore, delete-restore passes) | No general version history or diff undo |
| Results that outlive the chat reply | H 96 | works | development/real-tasks-2026-12-01.md tasks 3 and 13 (saved drafts in Library) | - |

## Task coordination

| Use case | Listed | State | Evidence | What is missing |
|---|---|---|---|---|
| Durable task board for agent work | H 14 | built, not proven | features/tasks/src/react/board/TaskBoard.tsx | No agent work queue run recorded |
| Separate profiles for specialist agents | H 28 | missing | no code found (no agent profiles) | Profiles |
| Delegate subtasks and get results back | H 29 | missing | apps/desktop/src/main/desktop-agent-turn-policy.ts:60 (subagents off) | Bounded delegation |
| A blocked task waits for a person | H 30 | partly | development/goals-report-2026-12-10.md (approval card); development/handchecks/owner-bugs-1-2026-12-09.md | Approval cards can expire |
| Goal with completion criteria | H 48 | works | development/goals-report-2026-12-10.md | - |
| Task dependencies decide readiness | H 62 | missing | no code found (no dependency field) | Dependencies |
| Reclaim work after a dead worker | H 63 | partly | packages/scheduler/src/sqlite.ts:66 (marks interrupted) | No automatic retake |
| Workers run without blocking chat | H 64 | built, not proven | features/tasks/src/adapters/schedule/service.ts | Not recorded while chatting |

## Desktop, browser and interface

| Use case | Listed | State | Evidence | What is missing |
|---|---|---|---|---|
| Native desktop app, no terminal needed | H 20 | works | development/real-tasks-2026-12-01.md (desktop parity runs) | Packaged installer use not recorded |
| Third-party clients | H 31 | missing | no code found (no documented client API) | Stable API |
| Desktop workspace in a browser | H 32 | partly | README.md (development mode only) | Skipped by decision |
| One session authority across interfaces | H 50 | partly | README.md (shared data folder) | Running both needs separate folders |
| Search past chats from the sidebar | H 66 | built, not proven | features/chat/src/react/ChatHistorySearch.tsx | No recorded pass |
| Compact chat while using another app | H 67 | partly | apps/desktop/src/renderer/App.tsx (dock only) | No floating mini window |
| Multiple or remote backends | H 75 | missing | no code found (no remote backend) | Remote connection |
| Rewind and branch from an earlier message | H 76 | missing | no code found (features/chat/) | Declined for now |
| Terminal UI | H 77 | missing | research doc says skip | Skipped by decision |
| Keyboard command palette | H 100 | missing | apps/desktop/src/renderer/App.tsx:214 (Cmd+K only toggles the dock) | Connect the shared platform's `CommandPalette` (@jini-ai/ui, available) |

## Safety and trust

| Use case | Listed | State | Evidence | What is missing |
|---|---|---|---|---|
| Approve sensitive actions in context | H 21 | works | development/evals/ (signing-cancel pass); development/handchecks/owner-bugs-1-2026-12-09.md | One calendar conflict case booked without a card |
| Separate execution environment for tools | H 49 | partly | features/tasks/src/tools/run-host.ts:62 (shell and file write off) | No sandbox (shared platform has one) |
| Restrict who can reach a chat bot | H 68 | built, not proven | apps/desktop/src/main/messaging-unpair.test.ts (test exists) | No live stranger-message check |
| Scan skills before trusting them | H 101 | partly | features/extensions/src/adapters/skills/file-policy.ts | File rules only; no content scan found |
| Keep secrets out of tool output | H 102 | works | development/real-tasks-2026-12-01.md task 15 (key shown masked) | Single recorded case |
| Credential vault separate from chat | H 103 | works | development/real-tasks-2026-12-01.md task 15; features/secrets-vault/ | - |

## Plugins and catalogs

| Use case | Listed | State | Evidence | What is missing |
|---|---|---|---|---|
| Catalog for discovering capabilities | H 24 | built, not proven | features/extensions/src/adapters/plugins/bundled-catalog.test.ts (test exists) | No recorded discover-and-enable pass; plugin-enable case failed |
| Extend without changing core | H 65 | built, not proven | plugins/agent/ | Removal build not checked here |
| Plugin UI adds widgets or views | H 73 | built, not proven | plugins/agent/workspace-starter/ui/; plugins/agent/difm-calendar | No recorded pass |
| Share a workflow with teammates | H 74 | missing | no code found (no skill or recipe export) | Export and import |
| Lifecycle hooks | H 97 | partly | features/extensions/src/adapters/plugins/skill-learning.ts | No general hook points |
| Several plugin kinds | H 98 | built, not proven | plugins/agent/; plugins/regular/ | No recorded pass per kind |
| Catalog shows what a plugin brings | H 99 | built, not proven | features/extensions/ | No recorded check |

## Everyday use cases (ten visible rows of the ranked list)

| Use case | Listed | State | Evidence | What is missing |
|---|---|---|---|---|
| Meal planning with a grocery list | R 3 | partly | development/real-tasks-2026-12-01.md rank 3 | Vegetarian cheese checks |
| Chart and metrics | R 13 | works | development/real-tasks-2026-12-01.md rank 13 | - |
| Meeting summary with decisions and owners | R 14 | works | development/real-tasks-2026-12-01.md rank 14 | - |
| Interactive calculator | R 28 | partly | development/real-tasks-2026-12-01.md rank 28 | Changing the form does not recalculate |
| Tutor | R 32 | works | development/real-tasks-2026-12-01.md rank 32 | - |
| Rewrite | R 34 | works | development/real-tasks-2026-12-01.md rank 34 | - |
| Slides | R 37 | built, not proven | development/real-tasks-2026-12-01.md rank 37 | Partial on 12-01; deck and PPTX support added since, not re-run |
| Language practice | R 56 | works | development/real-tasks-2026-12-01.md rank 56 | - |
| Quiz | R 61 | works | development/real-tasks-2026-12-01.md rank 61 | - |
| Translation | R 63 | partly | development/real-tasks-2026-12-01.md rank 63 | Date range wording (inclusive or exclusive) |

## Ten gaps most worth building next

Left out: items the shared platform plans, and items declined by decision.

1. Fallback engine when one fails or hits its limit (#39): a single usage limit stops chats and scheduled jobs.
2. Visible step checklist during long work (#47): people cannot tell progress or what was skipped.
3. Version history and undo for file and document changes (#95): trust to let it edit real files.
4. Usage and cost in chat and totals (#92): scheduled jobs spend quota unseen.
5. Interactive results that recalculate (ranked #28): a visible failure in a common request.
6. Delegating subtasks (#29): research and multi-part jobs run one step at a time.
7. Trigger a task from an incoming web event (#89): reacting to mail, forms or sites is otherwise polling.
8. Command palette (#100): a cheap way to find features. The shared platform already has the component, so only wiring is left.
9. Share or export a workflow (#74): the way useful recipes spread.
10. Skill and memory curator (#56, #80): learned material will pile up and conflict.
