# Desktop

DIFM's React shell, Electron app, and local browser host. Both modes wire the same Jini services, local stores, and agent adapters.

## Run it

Needs Node 24 or newer. Works on macOS and Windows. Install dependencies at the repository root. The repository root and this directory both provide the development commands.

```
corepack enable
pnpm install --frozen-lockfile
DIFM_DEV_PORT=5247 pnpm run dev # Node host + Vite at http://localhost:5247/
pnpm run desktop    # Electron + Vite hot reload on port 5178
cd apps/desktop    # for the remaining app-specific commands
pnpm start          # build, then run the built app
pnpm run typecheck  # TypeScript
pnpm run gates      # typecheck and build
pnpm run build      # dist/main, dist/preload, dist/renderer
pnpm run package    # installer via electron-builder (dmg on macOS, NSIS on Windows)
```

Browser mode requires `DIFM_DEV_PORT` in both `pnpm run dev` and direct web-host launches. Choose a free decimal port from 1 to 65535. There is no default. The host listens on IPv4 loopback and is reached at `http://localhost:<port>/`. Set `DIFM_DEV_OPEN=0` to print the URL without opening it. In PowerShell, set `$env:DIFM_DEV_PORT = '5247'` before running `pnpm run dev`. Electron uses port 5178 by default and can be configured separately with `DIFM_DESKTOP_DEV_PORT`. Reload the browser tab after changing renderer code. A browser extension that drives the page opens it as a visit from another site, which the host refuses. For a throwaway test copy only, `DIFM_DEV_OUTSIDE_PAGE=1` lets the page itself load from such a visit while local access is open. Data and commands keep their usual checks.

Both modes default to the Electron user-data folder for **Do It For Me**. The profile lease allows one database owner per directory. Give one mode a different `DIFM_USER_DATA_DIR` to run both together. Browser file imports use the browser picker, exports use browser downloads, and system notifications use browser permission. To request that permission, save the notification preferences in Settings.

The Assistant panel detects local coding CLIs on the login-shell PATH. Sign in through the CLI,
then choose it in the Local CLI picker. Use **Rescan PATH** after installing an engine. The
assistant starts a fresh text turn and saves the agent and model selection between launches.

- `src/main/composition/index.ts` wires the shared Jini assistant host and local services, binding each feature listed in `src/main/composition/manifest.ts`.
  The user-data directory holds `chats.db` for transcripts and run state, and `app.db` for local settings, MCP grants, saved charts, plugin layers, and task records. The app preserves legacy JSON chat files after import.
- `src/preload/preload.cts` exposes the bridge in `src/contracts/bridge.ts` over Electron IPC.
  `src/web-host` serves the same registered handlers over authenticated loopback HTTP and WebSocket.
- `packages/contracts/src/nav/panels.ts`: the built-in pages as data (`DIFM_PANELS`). `src/renderer/components/AppSidebar.tsx` renders them with `Sidebar` from `@jini-ai/admin/react`. Installed task types contribute panels from `app.db`.

Vite bundles the renderer. Electron Builder reads the pinned Electron version and uses pnpm's
isolated dependency layout to package `dist/` and the main process's production dependencies.
The Electron package downloads its executable on first desktop launch if it is not already cached.

Run `pnpm test` from the repository root. The Sheets and Slides regressions use headless Chromium
and the Slides regression samples its exported PNG with `ffmpeg` on `PATH`. Use Playwright's installed
Chromium (`pnpm exec playwright-core install chromium` from the root), Linux system Chromium, or
set `DIFM_CHROMIUM_PATH` to the desired executable. The test suite does not start the app or an AI engine.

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
5. Check the **Needs you** tab on **Tasks → All Tasks** for tasks that need you. Review drafts and handle submission yourself. Edit the task to record confirmed submission and its evidence.

While Apply to Jobs is enabled, desktop assistant runs can read granted external MCP tools. External MCP writes are paused. Upload a newer ZIP in **Add a plugin** to review an upstream revision.
