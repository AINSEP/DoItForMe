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

The shell has a window, the sidebar, placeholder pages, and a non-functional assistant panel. There is no database, agent, or chat backend yet.

- `src/main`: creates the window (context isolation on, Node integration off, sandbox on) and answers one IPC call: the app version.
- `src/preload/preload.cts`: the sandboxed bridge, `window.difm.getAppVersion()`. Its contract is `src/contracts/bridge.ts`.
- `src/renderer/nav/panels.ts`: the pages as data. `buildNav` from `@jini-ai/admin/core` turns them into sidebar groups, which `Sidebar` from `@jini-ai/admin/react` renders. Later the panel list will come from `app.db`, so plugins can add pages.

All packages are devDependencies because Vite bundles the renderer. The packaged app ships only `dist/`.
