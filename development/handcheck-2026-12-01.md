# December 1, 2026 hand check

## Browser mode

Checked on macOS in a headed Google Chrome window with a disposable browser profile. The Node host ran on port 5179 and used the gitignored `.difm-dev-data` directory.

| Check | Result |
| --- | --- |
| App and navigation | The shell loaded and displayed version 0.0.1. |
| Chat | Codex CLI with 6.2 Sol returned “DIFM browser check ready.” The answer and history entry were visible after a page reload. |
| Secrets | Created a disposable secret. The list showed the label and masked suffix. |
| Library | Opened Library, selected a disposable text file in Chrome’s picker, and read the imported document. Documents also imported and downloaded a file with its Unicode name and content intact. |
| Tasks | All Tasks loaded with its type and status filters. |
| Loopback access | The host listened on `127.0.0.1`. Manual HTTP checks returned 403 for a wrong Host, a foreign Origin, RPC and WebSocket requests without the token, and the profile database as a Vite asset. |
| Profile lease | Electron on port 5180 refused to open the browser’s data folder and reported the owning PID. Electron started alongside Chrome with an isolated Desktop profile. |
| Busy port | A second `npm run dev` on 5179 printed `already running at http://localhost:5179/` with the listener PID and exited successfully. |

Screenshots are saved locally in [the browser hand-check folder](handcheck-2026-12-01/web/), including the reply before and after reload, the masked secret, Library, and Tasks.

The Node host and Electron share the service composition, existing handlers, SQLite stores, and encrypted vault. Browser requests use a per-launch token supplied with the top-level page and carried in a request header or WebSocket subprotocol. Browser imports use file uploads, exports use browser downloads, and notifications use the Notification API with permission and an open tab. Browser video playback loads a local Blob before playing.

Electron retains its preload IPC, native window and dialogs, streamed local video, and operating-system notifications while the app is running. Electron’s Vite renderer retains hot reload. Browser development uses a page reload. Windows and external service delivery were outside this macOS hand check.

The implementation follows the user-data resolution and Jini directory lease used by Tovu, its loopback and forwarded-header checks, and its launcher ownership rules. A second browser launch with an occupied profile can open the existing browser host. A different mode needs a separate data directory or the current mode to close.

```sh
npm install
npm run dev       # http://localhost:5176/
npm run desktop   # app window, Vite on 127.0.0.1:5178

DIFM_USER_DATA_DIR="$PWD/.difm-dev-data" DIFM_DEV_PORT=5179 DIFM_DEV_OPEN=0 npm run dev
npm run gates
npm run typecheck
npm run build
```
