# Overnight lane A · 2026-12-01

## Job 1 · Bundle the Jini agent plugins

### What landed

Agent Plugins → Installed seeds 20 curated packages from the installed `@jini-ai/agent-plugins@0.7.3-next.3` exports. Each new row starts disabled. Seeding reconciles immutable package revisions by digest and preserves the enabled switch, local improvements, notes, and plugin data. A user-installed package with the same ID keeps precedence. DIFM supplies host guidance for Higgsfield and the two chart plugins.

Higgsfield's connect card starts browser OAuth. The desktop host seals credentials into `app.db` with Jini's AES-GCM sealer and an endpoint-bound vault record. Integrations manages individual tool grants. Jini federation freezes the proposed tool call for the native dialog, and DIFM rechecks the current connection, grants, and task policy before dispatch. Generation and unclassified Higgsfield operations require one confirmation per call. The reviewed discovery and polling tools use read grants when their live annotations permit it.

Included packages are `calendly`, `charts-echarts`, `charts-recharts`, `composio`, `ffmpeg-transcode`, `github`, `google-workspace`, `higgsfield-media`, `jev`, `kuinetic`, `meilisearch`, `opentelemetry`, `posthog`, `resend`, `sentry`, `shadcn-ui`, `slide-design`, `software-engineering`, `supabase`, and `ui-ux-design`.

### Skipped packages

| Packages | Reason |
| --- | --- |
| `wordpress`, `site-import`, `site-compliance` | CMS, site migration, and hosted-site compliance workflows. |
| `netlify`, `vercel`, `github-pages`, `cloudflare`, `fly`, `railway`, `render`, `s3-compatible` | Published skills focus on site or deployment operations. |
| `formspree`, `google-forms` | Integrate with a site's form delivery. |
| `shopify`, `commerce`, `stripe` | Storefront, hosted checkout, and site payments. |
| `google-login` | Site member sign-in and hosted Supabase Auth setup. |
| `langfuse` | Provider-only site tracing contribution. |

### Where to look

- `apps/desktop/src/main/plugins/bundled-catalog.ts` resolves the curated package exports and seeds the existing plugin registry. `bundled-guidance.ts` supplies host-specific guidance.
- `apps/desktop/src/main/plugins/higgsfield-*.ts` binds the hosted endpoint, published connect-card declaration, and native approval. `apps/desktop/src/main/desktop-{mcp,vault}-wiring.ts` composes the existing external MCP service and injects the vault.
- `apps/desktop/src/renderer/pages/agent-plugins/PluginConnectCard.tsx` renders the browser sign-in action. `packages/mcp-oauth/` composes published Jini OAuth and vault primitives behind an injected API.

### Owner walkthrough

1. Open **Agent Plugins → Installed**. Look for the **Bundled** label and **Disabled** switch. Open a plugin's details to inspect package files, local improvements, notes, and data. Save a note and reopen it after relaunching.
2. Enable **Higgsfield**. In **Connect Higgsfield**, click **Sign in with browser**, sign in, and return to **Integrations → External MCP**. Check readiness and allow **read** for a discovery or status tool. After a restart, use **Check connection** to reopen the saved connection.
3. Start a Codex or Claude Code chat and ask what image or video models the connected account offers. For an image request, grant **Allow writes** to the advertised generator and start a fresh chat with external writes enabled. When the desktop dialog appears, choose **Cancel** to exercise the no-spend path. Confirm only if you want the displayed request to run against your workspace credits.
4. If a task plugin such as Apply to Jobs enforces read-only external tools, turn it off before starting a generation chat.

### Gaps and Jini requests

- The verification was limited to the requested build, typecheck, and gates commands. Live OAuth, generation, approval clicks, and packaged startup on macOS and Windows still need an owner walkthrough.
- Higgsfield says existing dynamically registered clients stop working on **January 1, 2027**. The sign-in implementation uses dynamic registration. Continuing after that date requires a publicly hosted Client ID Metadata Document and a compatible callback. For Jini, expose a desktop metadata-client identity and redirect receiver that the host can supply to the OAuth flow. [Higgsfield migration notice](https://higgsfield.ai/blog/higgsfield-mcp-moves-to-cimd)
- Vendor-specific host contributions and credential schemes outside the Higgsfield browser flow await their own desktop wiring. Chart rendering currently supports pies. Generated assets are available in Higgsfield Assets or through the returned URL.
- DIFM uses a narrow synchronous SQLite vault adapter on the existing `app.db` handle. For Jini, expose a vault persistence adapter for hosts sharing a `node:sqlite` handle with synchronous feature writers, plus a desktop connect-card binder.

### Commits

- `9d2551d` Seed the curated Jini agent plugin catalog.
- `7d114ed` Connect Higgsfield with encrypted OAuth and call approval.

The root gates, typecheck, and build passed. The `@difm/mcp-oauth` workspace typecheck and build passed as well.

## Job 5 · Shared memory

### What landed

**Work → Memory** manages entries in `app.db`. Saved entries carry a fact, preference, or instruction kind, pin state, source, creation time, and last use. FTS5 powers word search. Manual entries are saved immediately. `memory_propose` stages an assistant suggestion with its originating run ID. Accept makes it available for recall, and Reject removes the candidate. Exact duplicates are detected, and pending suggestions are capped at eight per run and 200 total. The write guard limits entries to 500 UTF-16 code units and checks for prompt injection, credential patterns, and invisible characters.

Each run gets one digest assembled from accepted entries. It selects pinned entries first, then full-text matches from the current user message, then recent entries. The digest stays fixed for the run and fits within eight entries and 2,200 UTF-16 code units. `memory_search` can additionally retrieve up to six current saved entries. Codex and Claude Code use their existing DIFM tool bridge. OpenCode uses the published Jini CLI adapter and receives the two memory operations through a run-scoped bridge with host-side execution checks.

### Where to look

- `packages/memory/` owns the storage port, FTS5 migration and adapter, write policy, and digest. `packages/memory/README.md` describes the Jini lift.
- `apps/desktop/src/main/memory-wiring.ts` binds the existing database handle. `apps/desktop/src/main/memory/` owns IPC validation, tool registration, and memory tool scope.
- `apps/desktop/src/contracts/memory.ts` defines the preload contract. `apps/desktop/src/renderer/pages/memory/` owns the Work navigation contribution and editor, search, and candidate views.

### Owner walkthrough

1. Open **Work → Memory → Add memory**, choose **Preference**, and save a harmless preference such as “I prefer ISO dates.” Search for “ISO,” open **Edit**, then click **Pin**.
2. Start a fresh Codex chat and ask what date format you prefer. Repeat in new Claude Code and OpenCode chats. Ask the assistant to call `memory_search` for “ISO” to check live lookup.
3. In Chat, ask the assistant to remember a new, non-sensitive preference. In **Work → Memory → Candidates**, verify that the suggestion is pending. Ask about it in a fresh chat before accepting it. Then click **Accept**, switch to **Saved**, and look it up. Ask for a second suggestion and use **Reject**.
4. In **Saved**, unpin and delete the walkthrough entry. Use a new chat to check recall after deletion. Reload the desktop and revisit **Work → Memory** to check persistence.

### Gaps and Jini requests

- The build checks cover TypeScript, ESLint, and bundling. The owner walkthrough still needs to verify live CLI delivery, tool calls, and packaged startup on macOS and Windows. OpenCode currently uses DIFM’s installed CLI route. ACP parity remains separate.
- Suggestion extraction uses the selected assistant and `memory_propose`. The published Jini `extractFacts` helper requires a provider HTTP configuration. DIFM reuses the published note validator and credential scanners. For Jini, expose a transport-independent extraction prompt and response validator that hosts can reuse with existing CLI authentication.
- Promote the curated storage and digest API to `@jini-ai/memory/curated`. Add a run-scoped catalog view alongside execution authorization, so an engine can discover only the tools its run can call.
- Credential and injection checks use patterns. Prior chats may contain text the assistant has already echoed from memory.

### Commits

- `7bc8304` Add reusable SQLite memory and bounded recall.
- `8b8f9c7` Wire shared memory into desktop chat and Work.

The prescribed root gates, typecheck, and build and the memory workspace typecheck and build passed. Verification followed the overnight restriction on tests and app launches.

## Job 8 · Notes and document action items

### What landed

- **Work → Notes** creates and edits rich-text Markdown notes in `app.db`. FTS5 searches titles, bodies, and tags. Typed links connect notes to other notes, tasks, and Library items, and those records show backlinks. Revision checks protect concurrent edits and assistant appends.
- **Work → Library** brings together existing PDFs, notes, imported Word documents, Markdown, UTF-8 text and transcripts, and raster images. Edit an imported text document as a linked note. Insert Library images into the editor by reference. Open an existing cover-letter draft under its task to edit it before approval.
- **Action Items** ships as a bundled agent plugin that starts disabled. A chat can pass a selected source reference to the plugin. The host checks source access and verifies the proposed quotation against the source text. **Work → Action Items** shows each proposal with its owner, due date, and source location. Approval and creation of the linked To-do commit together. Dismissal saves a decision without creating a task.
- The **weekly-review-planning** skill reads completed and waiting tasks, then saves a linked planning note when requested. The three assistant note tools are `note_create`, `note_search`, and `note_append`.

### Where to look

- `packages/editor/` contains the TipTap component, toolbar, Markdown support, and Library image port. `packages/notes/` contains the domain API, migrations, and injected SQLite adapter.
- `apps/desktop/src/main/notes-wiring.ts`, `main/notes/`, and `main/action-items/` connect the desktop database, native import, assistant tools, and review queue. The preload contract is in `apps/desktop/src/contracts/notes.ts`.
- `apps/desktop/src/renderer/pages/{notes,library,action-items}/` contains the three Work pages and the cover-letter editor.
- `plugins/agent/action-items/` contains the bundled manifest and skills. The workflows draw on the Hermes document, meeting, weekly-review, and Obsidian references.

### Owner walkthrough

1. Open **Work → Notes → New note**. Add a heading, checklist, link, and tag, then save. Switch to **Markdown source** to copy or paste Markdown. Search for a word from the note and reopen it. Link the note to another note or task and open the target to see the backlink.
2. Open **Work → Library → Import file** with a real Word file, Markdown file, transcript, or image. For Word or transcript text, choose **Edit as linked note**. For an image, go back to your note and choose **Insert Library image** in the toolbar. For an existing job application, open a **Cover letter · Draft** artifact and choose **Edit cover letter**.
3. In **Agent Plugins → Installed**, enable **Action Items**. Open a real Library document and choose **Copy chat reference**. For a PDF, open it in **Work → PDFs**, choose **Share with assistant**, then copy the reference. Paste the reference into a Codex or Claude Code chat and ask to extract action items. For a saved note, copy its reference from **Work → Notes**.
4. Open **Work → Action Items**, check the source quote and location, and then approve an item or dismiss it. Choose **Open task** after approval to see the To-do and its source link.
5. Ask Codex or Claude Code to run a weekly review and save it. Open **Work → Notes** and search for `weekly-review` to inspect the summary, linked tasks, and proposed next steps.

### Gaps and Jini requests

- Word import extracts the main body as text. Documents open in the editor as linked notes, and the PDF workflow uses the existing viewer. Scanned PDFs need a text layer or a supplied transcript. Verified quotation text is whitespace-normalized, and draft deduplication uses an exact fingerprint.
- The weekly report uses the task status history to date completions and uses the current waiting statuses. Notes and action tools use the existing full desktop tool profile for Codex and Claude Code. OpenCode still has the memory-only tool profile.
- Publish a CMS-independent `@jini-ai/editor` with the Markdown and image-resolver contract, and an injected FTS5 `@jini-ai/notes` adapter. A Jini run-scoped tool catalog and a typed task-completion event would simplify plugin visibility and the weekly report.
- Gates, typecheck, and build passed at the root. The editor and notes workspace build and typecheck also passed. Vite reported its size warning for the lazy editor chunk. The overnight restriction kept verification to the prescribed commands. The owner walkthrough still needs to exercise desktop interaction, live assistant calls, and packaged Word import on macOS and Windows.

### Commits

- `b85c4dc` Add reusable rich text editor and SQLite notes.
- `2e50bdd` Wire desktop notes and action item review.
