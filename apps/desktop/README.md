# Desktop

The Electron app, its restricted preload bridge, the React shell, and packaging. This is where DIFM wires Jini, local stores, agent adapters, and the sidebar. No website-making, vendor SDKs, plugin schemas, or unrestricted filesystem and process access in the renderer.

## Run it

Needs Node 22.18 or newer (tests and scripts use Node's built-in TypeScript support). Works on macOS and Windows.

```
npm install
npm run dev        # Vite dev server + Electron window with hot reload
npm start          # build, then run the built app
npm run typecheck
npm test
npm run build      # dist/main, dist/preload, dist/renderer
npm run package    # installer via electron-builder (dmg on macOS, NSIS on Windows)
```

The Assistant panel runs a Codex CLI smoke test. Install `codex` on your login-shell PATH and run
`codex login` before launching the app. Send a message to start one text-only turn, or use Stop to
cancel it. Each turn starts fresh with no tools, plugins, file attachments, or prior chat context.
The UI does not reopen saved turns yet.

- `src/main` creates the sandboxed window and owns the Jini assistant host, Codex runs, and JSON
  transcripts at `chats/conversations.json` under Electron's `userData` directory.
- `src/preload/preload.cts` exposes the app version and the narrow chat bridge in
  `src/contracts/bridge.ts`. The chat IPC accepts calls only from the app window's trusted main frame.
- `src/renderer/nav/panels.ts`: the pages as data. `buildNav` from `@jini-ai/admin/core` turns them into sidebar groups, which `Sidebar` from `@jini-ai/admin/react` renders. Later the panel list will come from `app.db`, so plugins can add pages.

Vite bundles the renderer. Electron Builder packages `dist/` and the production dependencies
needed by the main process and Jini's required peers.
