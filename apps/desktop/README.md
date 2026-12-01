# Desktop

The Electron app, its restricted preload bridge, the React shell, and packaging. This is where DIFM wires Jini, local stores, agent adapters, and the sidebar. No website-making, vendor SDKs, plugin schemas, or unrestricted filesystem and process access in the renderer.

## Run it

Needs Node 22.18 or newer (tests and scripts use Node's built-in TypeScript support). Works on macOS and Windows. Install dependencies at the repository root, then run desktop commands from `apps/desktop`.

```
npm install
cd apps/desktop
npm run dev        # Vite dev server + Electron window with hot reload
npm start          # build, then run the built app
npm run typecheck  # ESLint limits and TypeScript
npm run gates      # typecheck and build
npm test
npm run build      # dist/main, dist/preload, dist/renderer
npm run package    # installer via electron-builder (dmg on macOS, NSIS on Windows)
```

The Assistant panel detects local coding CLIs on the login-shell PATH. Sign in through the CLI,
then choose it in the Local CLI picker. Use **Rescan PATH** after installing an engine. The
assistant starts a fresh text turn and saves the agent and model selection between launches.

- `src/main` creates the sandboxed window and owns the Jini assistant host and local CLI runs.
  Electron's `userData` directory holds `chats.db` for transcripts and run state, and `app.db` for local settings, MCP grants, saved charts, plugin layers, and task records. The app preserves legacy JSON chat files after import.
- `src/preload/preload.cts` exposes the app version and the narrow chat bridge in
  `src/contracts/bridge.ts`. The chat IPC accepts calls only from the app window's trusted main frame.
- `src/renderer/nav/panels.ts`: the pages as data. `buildNav` from `@jini-ai/admin/core` turns them into sidebar groups, which `Sidebar` from `@jini-ai/admin/react` renders. Installed task types contribute panels from `app.db`.

Vite bundles the renderer. Electron Builder packages `dist/` and the production dependencies
needed by the main process and Jini's required peers.

## PDFs

Open **Work → PDFs** to open, search, and fill a PDF and save a copy. To give the assistant access,
select **Share with assistant**, copy the reference, and paste it into the message that requests the
work. The assistant reads only shared references in that message. Fill, merge, and split results
appear in the library as drafts for review and export.

## Apply to Jobs demo

1. Open **Agent Plugins → Add a plugin**, review the bundled **Apply to Jobs** package, then install it.
2. Open **Installed** and enable **Apply to Jobs**. Its details show package files, local improvements, notes, and task data.
3. Open **Tasks → Job Applications**. Add a task or choose **Import from markdown tracker**, review the status mapping, and confirm. The tracker needs Company, Role, and Status columns.
4. Use **Reference data** to add confirmed profile facts, saved answers, and ATS notes. Ask Codex or Claude in Chat to screen a posting and save a draft.
5. Check **Work → Inbox** for tasks that need you. Review drafts and handle submission yourself. Edit the task to record confirmed submission and its evidence.

While Apply to Jobs is enabled, desktop assistant runs can read granted external MCP tools. External MCP writes are paused. Upload a newer ZIP in **Add a plugin** to review an upstream revision.
