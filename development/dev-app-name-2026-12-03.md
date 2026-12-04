# Development app identity

The macOS desktop launcher prepares an APFS clone of the installed Electron bundle under `apps/desktop/.dev-app/`. It sets the native name, bundle ID and icon, then ad-hoc signs the clone before publishing it to the cache. The version and PNG content identify the cache entry. Electron still starts from `Contents/MacOS/Electron`, which keeps its development-mode behavior. The existing profile selection runs before the development app name is set. Windows and Linux use Electron’s app-name and window-icon APIs.

The main build compiles the two self-contained preloads in a staging directory and replaces each output file atomically. This keeps the preload paths available to a running desktop app throughout compilation.

## Verification

| Check | Result | Evidence |
| --- | --- | --- |
| Start the development app | Pass · A | `npm run desktop` started the app on port 5293 from the signed clone. The menu bar and Dock displayed **Do It For Me**. |
| Find and reopen the app from the Dock | Pass · A | The Dock showed the yellow task-list icon and **Do It For Me**. Selecting the tile for the test bundle foregrounded the verification process. |
| Switch back to the app with Cmd-Tab | Pass · A | The switcher showed **Do It For Me** and the yellow icon, and selection returned to the test PID. |
| Open and close About | Pass · A | The app menu opened the native About panel. It displayed the product name, icon and version. Its system close button dismissed it. |
| Reuse the launch cache and isolated profile | Pass · A | A cache hit kept the same executable inode. Changing an isolated copy of the PNG produced a new bundle that passed `codesign --verify --deep --strict`. Both stock and branded launches wrote the app profile lease and Chromium session state under the same throwaway `DIFM_USER_DATA_DIR`. |
| Quit from the macOS app menu | Pass · B | The cached relaunch reused the same plist inode. **Quit Do It For Me** closed the app and released port 5293 with exit 0. Process shutdown took about a minute on the verification machine. |
| Replace the preloads while running | Pass | `node scripts/build-preload.ts` replaced both output inodes while the branded app was running. Both files were readable through 1,802 samples during the rebuild. |
| Seeded browser hand-check | Pass · A | `npm run seed:demo` populated a separate throwaway profile. `npm run dev` served that profile at `http://localhost:5293/`. Playwright MCP’s bundled Chromium displayed the dashboard at both requested sizes and finished the five flows below. |
| Build and gates | Pass | `npm run build --workspace @difm/sortable-nav && npm run gates` exited 0. The gates covered lint, type checks, build, Spanish strings, 577 parity classifications with zero errors, and the playbook fixture check. |

## Native screenshots

| Surface | Before | After |
| --- | --- | --- |
| Menu bar | [Electron](dev-app-name-2026-12-03/before-menu.png) | [Do It For Me](dev-app-name-2026-12-03/after-menu.png) |
| Dock | [Existing runtime icon](dev-app-name-2026-12-03/before-dock.png) | [DIFM icon and label](dev-app-name-2026-12-03/after-dock.png) |
| About | [Electron](dev-app-name-2026-12-03/before-about.png) | [Do It For Me](dev-app-name-2026-12-03/after-about.png) |
| Cmd-Tab | | [Do It For Me](dev-app-name-2026-12-03/after-cmd-tab.png) |

## Seeded browser flows

1. Set Light and Dark from quick settings. Reloading preserved Dark. Switching to Español translated the settings heading and close control, which dismissed the panel.
2. Opened **Check the venue hold for Moonpool pilot** from the Dashboard, saved it as Done, and confirmed the new status in the task detail and activity.
3. Found **Moonpool Studio Lease.pdf** under Folders → Leases, opened it, and inspected page 2 of 3 at 125% zoom.
4. Renamed **Lantern Kelp Pilot Kickoff** in Docs and confirmed the new title after reloading.
5. Opened the failure notification for **East Ramp weekly audit**, confirmed the failed run, and saw the unread count drop from two to one.

| Viewport | Light | Dark |
| --- | --- | --- |
| 1024×700 | [Light dashboard](dev-app-name-2026-12-03/browser-1024-light.png) | [Dark dashboard](dev-app-name-2026-12-03/browser-1024-dark.png) |
| 1440×900 | [Light dashboard](dev-app-name-2026-12-03/browser-1440-light.png) | [Dark dashboard](dev-app-name-2026-12-03/browser-1440-dark.png) |

## Design review and parity

- Jini’s `gstack-design` review covered the macOS menu, Dock, switcher and About screenshots. The name is readable at native sizes, the task-list mark is recognizable in each surface, and About keeps the standard macOS controls and visual hierarchy. The Dock already displayed the yellow icon after the old runtime fallback ran. The old bundle still identified itself as Electron, and the old About panel showed Electron’s icon and version.
- The dashboard kept the name and icon visible in both themes. At 1024×700 the cards stacked without horizontal overflow, and at 1440×900 related cards were visible side by side. Quick Settings, Rename, Notifications and the assistant exposed named close controls. The PDF viewer had a visible Back to folder control and named page and zoom buttons. The initial PDF load took time on the busy verification machine and displayed progress text until the viewer was ready.
- Tovu’s desktop launch resolves the installed Electron binary and starts it with `.`. Its branding workflow uses a ten-slot iconset and macOS `iconutil`, its Dock fallback uses Jini’s desktop-host helper, and its profile override runs before app readiness. DIFM follows those patterns and uses the coordinator’s APFS clone and signing steps for the dev bundle. [Tovu Electron adapter](/Users/la/Programming/Tovu/apps/desktop/scripts/adapters/live-electron.ts:21), [Tovu icon build](/Users/la/Programming/Tovu/development/scripts/build-brand-icons.mjs:91), [Tovu Dock icon](/Users/la/Programming/Tovu/apps/desktop/src/main/windows/dock-icon.ts:1), [Tovu profile setup](/Users/la/Programming/Tovu/apps/desktop/src/main/boot/boot-steps.ts:41).
- The launch, Dock, switcher, About and relaunch flows cover the changed native surfaces. Renderer controls use their existing command mappings. macOS owns the About close button, Dock tooltip, app menu and switcher labels. The product name is shared across locales.

## Verification limits and cleanup

- The cold check used `npm run desktop`. The warm checks called `scripts/dev.ts` directly to exercise the same launch path with the already-built output. One warm attempt overlapped Vite’s production renderer rebuild and could not load `dist/renderer/nav/panels.js` while Vite was replacing its output. The retry after compilation succeeded. The preload staging change covers the two preload files.
- The cold app released its profile lease on quit and needed a PID-scoped termination to finish during the concurrent rebuild. The warm app exited normally through its menu. The browser host shut down after SIGTERM to its PID. Port 5293 was free at the end and the throwaway profiles were removed.
- Windows and Linux runtime appearance, packaged installers, and live assistant accounts were unverified. The local `main` snapshot at the start of implementation was `9d13273d`.
