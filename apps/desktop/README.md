# Desktop

The Electron app, its restricted preload bridge, the React shell, and packaging. This is where DIFM wires Jini, local stores, agent adapters, and the sidebar. No website-making, vendor SDKs, plugin schemas, or unrestricted filesystem and process access in the renderer.

## Run it

Needs Node 22.18 or newer (tests and scripts use Node's built-in TypeScript support). Works on macOS and Windows.

```
npm install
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
  Electron's `userData` directory holds `chats.db` for transcripts and run state, and `app.db` for local settings, MCP grants and saved charts. The app preserves legacy JSON chat files after import.
- `src/preload/preload.cts` exposes the app version and the narrow chat bridge in
  `src/contracts/bridge.ts`. The chat IPC accepts calls only from the app window's trusted main frame.
- `src/renderer/nav/panels.ts`: the pages as data. `buildNav` from `@jini-ai/admin/core` turns them into sidebar groups, which `Sidebar` from `@jini-ai/admin/react` renders. Later the panel list will come from `app.db`, so plugins can add pages.

Vite bundles the renderer. Electron Builder packages `dist/` and the production dependencies
needed by the main process and Jini's required peers.
