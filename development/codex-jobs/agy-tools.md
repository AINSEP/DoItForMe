# Codex job: Gemini through Antigravity (agy) gets DIFM's app tools

The problem has been known since 2026-12-01: agy chats get no app tools.
- `usesScopedChatMcp()` (`apps/desktop/src/main/desktop-agent-turn-policy.ts:23`) lets only codex and claude through.
- The eval host refuses agy (line ~344).

Jini already solved it (Tovu's read of Jini main; shipped by 0.7.6):
- `@jini-ai/agent-runtime` `src/defs/antigravity/index.ts` ~L289-345, `externalMcpInjection: 'env-passthrough'`.
- agy has no per-run MCP flag or env and ignores workspace `.agents/mcp_config.json`. It reads only global `~/.gemini/config/mcp_config.json`.
- **One-time:** `@jini-ai/mcp` `mcp install antigravity` registers an env-free `jini-mcp` bridge entry there.
- **Per run:** the daemon's `computeChildEnv` puts JINI_RUN_ID, JINI_DAEMON_URL and JINI_DAEMON_TOKEN on agy's spawn env. agy passes them to the MCP child.

## Do
1. **Upgrade.** Move every `@jini-ai/*` package to the same newest published version: 0.7.7 if it is out, else 0.7.6. Fix the breakages.
2. **Gate.** Let agy through `usesScopedChatMcp` / `desktopToolProfile` and the eval-host check, using Jini's env-passthrough. Don't write a DIFM-only scoped config, and don't share the scoped key with other processes.
3. **Setup.** When agy is picked and the bridge isn't registered, the user and the AI get one approval card: "Let Gemini use Do It For Me tools". It runs Jini's `mcp install antigravity`.
   - It writes only the documented entry into `~/.gemini/config/mcp_config.json` and keeps the other entries.
   - Add a registry command for setup and status, a parity entry, and a Settings row with an icon button and en/es tooltip.
4. **Never relocate HOME for agy** (it breaks sign-in). See the private lessons tracker (agents on the owner’s machine have its path).
5. **Evals.** `--engine agy` is already in `evals/` on branch `evals/model-compare`; carry it over.
   - The eval host must not register the bridge itself. If it is missing, fail with a clear message telling the owner to approve setup once.
6. **Guidance.** Remove the "agy has a browser-only profile" text in `desktop-agent-turn-policy.ts` once tools work.

## Rules
- Read AGENTS.md. IRON RULE. Never touch the owner's userData or port 5176.
- Do NOT run evals, journeys or test suites. Run `npm run gates`.
- Commit with explicit `git add`. Report in `development/agy-tools-2026-12-06.md`.

## Reference: Tovu already does this
- `Tovu/apps/desktop/src/desktop-agent-runtime.test.ts:123` and `:163`: Tovu installs a static Electron connector for agy before dispatch.
  - `mcp.prepare({agentId:'antigravity', allowed})` runs `installOwnedJsonAgent`: server "jini", command `process.execPath` plus `bridge.js`, env `ELECTRON_RUN_AS_NODE=1`, with no run secret in the file.
- It refuses the setup unless the per-provider `userMcp` capability is approved: `allowPersonalMcpSetup = nativeCapabilities.userMcp` in Tovu `apps/desktop/src/desktop-agent-turn-policy.ts`; test at `desktop-agent-turn-policy.test.ts:140-147`.
- Copy that pattern. The approval card above is how `userMcp` gets approved.

## Review checklist: Jenzi hit these (commit caeb197 on jenzi/visible-shell)
- Nothing is written to `~/.gemini/config/mcp_config.json` before the owner approves the card. That includes the AINSEP entry.
- The registered server name matches the permission grant. Jenzi registered "jenzi" while the grant covered `jini/*`.
- HOME is never changed.
- Jenzi's test, `apps/shell/e2e/agy-approval.test.mjs`, shows the pattern: a scripted first agy turn calls a tool through the real bridge.
