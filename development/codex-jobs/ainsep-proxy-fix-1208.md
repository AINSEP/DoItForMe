# Fix AINSEP Chrome demo setup (proxy probe fails), branch codex/ainsep-proxy-fix

Start from `codex/ainsep-proxy-fix`, cut from `codex/refactor` at `70849242`.

**Symptom.** In the headed Mac demo run on 2026-12-08, both `demo-script-chrome-share` and `demo-script-chrome-cancel` errored before the AI ran:
`page.goto: net::ERR_PROXY_CONNECTION_FAILED at http://127.0.0.1:<port>/__proxy-denied`.

Here is what the setup did:
- AINSEP built fine (`dist/chrome`).
- The extension is loaded into a throwaway Chrome for Testing. Launch: `evals/lib/ainsep.mjs` around line 133. It uses `--proxy-server=${site.proxy}`, `--proxy-bypass-list=<-loopback>` and `--host-resolver-rules=MAP * ~NOTFOUND`.
- The proxy probe at line 158 fails.
- The fixture server listens on `127.0.0.1:0` (`evals/lib/ainsep-sites/server.mjs:190`), with proxy = `http://127.0.0.1:port` and origin = `http://localhost:port`.

The Codex Cloud demo run marked these 2 cases "not runnable" too.

**Do:**
1. Find the root cause. Some candidates:
   - the host-resolver rule interacting with the proxy;
   - the proxy URL scheme or format Chrome for Testing 1228 expects;
   - `env` dropping something;
   - a race in server.listen, because `server.address()` is read before 'listening'.
2. Fix it in the eval harness only. Keep the guarantees: deny-by-default fixture network, the verified unpacked AINSEP, and the disposable profile. Never use the owner's Chrome or profile.
3. Prove the AINSEP setup works up to "Connected" in headless=new. Don't run the AI turns in the cloud; the owner reruns the 2 cases on the Mac.

Gates must pass. Report: `development/ainsep-proxy-fix-report-2026-12-08.md`.

## Rules (all DIFM Codex jobs)
- You may run unit/integration tests (Vitest, Node) in this Codex Cloud sandbox. Do NOT run demo-script cases, `pnpm run evals`, or `pnpm run journeys`. No headed runs, no Mac.
- No Jini (`@jini-ai/*`) edits; report needed Jini changes in your report. No OS keychain or safeStorage.
- Iron rule: any user control you add or change keeps a registry command and a `development/parity/route-tool-parity.json` entry.
- Gates: `DIFM_GUARD_BASE=70849242 pnpm run gates` and `pnpm run guards:fixtures` must pass. No raised ceilings, new allowances or recaptured baselines.
- Push only codex/ainsep-proxy-fix. Never push main or codex/refactor.
- Report: what you ran, before/after output, shas, anything left.
