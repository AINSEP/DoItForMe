# R0a security and browser port handoff

The existing skill command IDs, grants, and exact-input approvals are unchanged. Terminal requests now require an executable declared by the selected skill and found on DIFM’s PATH. Approval is bound to the resolved executable, and permission and availability are checked again at use. The file commands share one policy for reads, directory listings, and writes, using the actual profile root in both hosts. Approval is bound to the canonical target and its parent. Errors do not echo protected paths or raw filesystem errors. These checks protect the file commands and do not sandbox an approved native executable or other local processes.

Caller-provided links use the shared HTTP(S) policy across MCP OAuth, Electron navigation, Chat, Views, notification posts, and the browser shell. Native notification settings still open the fixed OS destination through a separate no-argument action. Both browser launch paths require an explicit decimal `DIFM_DEV_PORT` before any port operation. The Electron renderer port is unchanged. An existing browser profile is only reopened on the requested port.

Source review found no static or dynamic callers for `toggle-tool.ts` or `SheetEditor.tsx`. The Sheets route uses the Office and embedded workbook components. Removed only the `SheetEditor.tsx` entry from the renderer-effects baseline.

## Local verification

Reviewed both launch paths, the command registry’s approval and use sequence, the renderer routes and plugin discovery paths, and the native and browser link handoffs. `node --check` passed for all 14 changed or added TypeScript files. Dependencies were already present. No gates, lint, typecheck, build, test suites, evals, journeys, browser runs, or browser downloads. Port 5176 and the owner’s profile were untouched.

## Cloud and owner verification

Use a disposable `DIFM_USER_DATA_DIR`, a separate disposable folder for allowed files, and an unused port other than 5176. Run the Cloud code gates after integration. For the approved runtime follow-up, cover the following cases.

- **Terminal.** From Chat, allow a declared, installed fixture executable only after approval. Withhold approval and confirm nothing runs. Reject empty declarations, undeclared and missing commands, and a declaration or executable that changes while approval is pending.
- **Files.** From Chat, approve a UTF-8 read, an ordinary directory listing, and creation and replacement of a text file outside the profile. Deny the profile root and its descendants, all three vault key names, databases, sidecars, and new writes at protected destinations. Check mixed-case protected names, a parent symlink into the profile, a symlinked leaf, and a hard-linked file. Check that a parent listing omits protected entries and aliases, that a similarly named sibling folder stays accessible, and that changing a target or its parent invalidates a pending approval. On Windows, cover junctions, short names where enabled, alternate data streams, and device paths. Inspect denials for private paths.
- **Links.** Use normal HTTP and HTTPS links through Chat, Views, window navigation, notification posts, and a controlled OAuth fixture. Reject malformed, credential-bearing, and non-web links without handing them to the OS or browser. On macOS and Windows, verify that `notification.openSettings` still opens native notification settings. Check that the same OS deep links are rejected through the generic openers.
- **Ports and routes.** For both `npm run dev` and direct web-host startup, reject unset, empty, non-decimal, zero, and out-of-range ports before any network probe or bind. Confirm both paths accept the same valid free port and use `localhost`. Confirm a busy port is reported and a profile running on a different port is not opened. Open Sheets through Office and a View to confirm the live editors remain reachable.
