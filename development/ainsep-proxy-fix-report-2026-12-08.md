# AINSEP fixture proxy fix — December 8, 2026

- Branch: `codex/ainsep-proxy-fix`
- Starting commit: `ec4f205edf2b862f5dda11952eb0d3b4db1bed08`
- Guard base: `70849242abdab034cac7a2bdf31d80267305fba7`
- Harness fix: `4a9c955c4ee6cb31bf60308c3051b690f555aeed`
- AINSEP source built for verification: `6114e6648c6b377a461c24c9922ec378ad7edcfb`

## Root cause and fix

Chromium applies `--host-resolver-rules` when resolving the proxy itself, even though its address is the literal `127.0.0.1`. The catch-all `MAP * ~NOTFOUND` prevented Chrome from reaching the proxy. This was not a listener race: `startBrowserFixture` already awaits `listening` before reading the port. The original and fixed probes used the same live fixture, HTTP proxy URL and browser environment.

The harness now excludes only `127.0.0.1` from the resolver rule. A port-qualified exclusion was tried and did not work. The fixed HTTP proxy endpoint and `<-loopback>` bypass override are unchanged. The fixture still never forwards, rejects direct requests and non-fixture origins, and destroys CONNECT and upgrade sockets. Extension verification, native host registration, and disposable profile handling are unchanged.

## Headless verification

With Playwright Core 1.65.2 and Linux Chromium 156.0.8078.79, I launched only the fixture and the browser in `--headless=new`, with a fresh temporary profile per run. I held the launch environment, proxy URL and bypass arguments constant and changed only the resolver rule.

| Resolver rule | Result |
| --- | --- |
| `MAP * ~NOTFOUND` | `page.goto: net::ERR_PROXY_CONNECTION_FAILED` on `/__proxy-denied`; proxy recorded no denied request |
| `MAP * ~NOTFOUND, EXCLUDE 127.0.0.1:<port>` | Same connection failure |
| `MAP * ~NOTFOUND, EXCLUDE 127.0.0.1` | Denied probe returned 403 and was recorded in absolute form. Allowed probe returned 200 and was recorded on the fixture. A separate `.invalid` origin also returned 403 and was recorded as a non-probe rejection. |

The standalone setup-only check invoked `buildAinsep` and `openAinsep` with `headed: false`, a demo fixture, and the `/share` and `/private` tabs. The real `npm run build:dev` produced `dist/chrome` and passed the harness's build checks. Managed Linux Chromium stopped at `Extensions.loadUnpacked` with “Loading of unpacked extensions is disabled by the administrator.” The official Chrome for Testing revision 1228 download returned HTTP 403 under the Cloud network policy. **The real extension's `Connected` state remains unverified.** With a permitted Chrome for Testing installation, repeat the setup-only check and confirm `openAinsep` returns with `isConnected() === true` and `assertIsolated()` passes. The owner still needs to rerun both demo cases on the Mac.

No AI turns, demo cases, eval suites, journeys, headed sessions, owner profiles or Jini edits.

## Gates

Both required commands exited 0 using Node 24.22.3 and the pinned pnpm 10.33.2.

- `DIFM_GUARD_BASE=70849242 pnpm run gates` — parity classified 695 routes and IPC actions with zero errors. The build, type checks, guard checks and playbook checks passed.
- `pnpm run guards:fixtures` — negative guard fixtures passed, including demo metadata checks without launching an eval.
- `node --check evals/lib/ainsep.mjs` and `git diff --check` passed. No guard ceilings, allowances or baselines changed.
