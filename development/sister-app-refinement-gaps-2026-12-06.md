# Sister apps vs the package refinements (2026-12-06)

These are read-only answers from each app's own session. Nothing was changed.

**Tovu** reviewed all seven refinements and agrees. It will add them to the private playbook after the owner confirms. Its changes to them:
- The tool catalog *is* the procedure layer. Don't build a second registry.
- The live-source export condition is for private packages only.
- pnpm is recommended for new apps.

**Open Marketing:** 1 has, 6 partial.
- **Has:** no IPC or HTTP routes inside features.
- **Gaps:**
  - no rule that packages never import features;
  - no live-source condition, so the desktop dev server can run a stale `dist`;
  - only one feature exports `./testing`, and few suites run against both the memory double and the SQL adapter;
  - no contribution interfaces;
  - no separate conformance script;
  - no per-slice manifest.

**Jenzi:** 0 has, 5 partial, 2 missing.
- **Missing:**
  - contract suites (its tests are end-to-end only);
  - hooks as props, which is missing by design: Jenzi's rule is that views call their own `hooks.ts`.
- **Partial:**
  - two features import `settings/i18n`;
  - some hooks fetch or open event streams directly, around the tool `invoke`;
  - `Shell.tsx` imports every feature, and there is no contribution registry;
  - there are two composition roots.
- **Context:** ADR-0001 says Jenzi owns no packages of its own and its shared logic goes in Jini.
