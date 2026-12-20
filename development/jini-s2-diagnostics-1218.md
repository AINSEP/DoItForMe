# Jini swaps for desktop diagnostics

- **30 — Swapped.** The diagnostics panel now uses Jini's `collectProcessTreePids` with the same OS usage inventory and Electron memory sampler. The host checks that the root appeared in the inventory and excludes the exact inventory probe before collecting descendants. Child relationships still come from PIDs and parent PIDs. Electron process attribution, product labels, CPU and memory warnings, and panel polling still come from the desktop composition.
- **31 — STALE.** Main already opens the Jini SQLite trace provider through the opt-in trace session introduced in `104ce0ee`. The current provider writes `trace.sqlite`. The earlier `traces.db` reader remains available through `development/scripts/trace-cause.mjs`.
- **75 — Skipped.** The published window lifecycle lacks the native pre-close event needed to drain capture before the window closes. The app-version bridge's registered callback receives no sender frame and exposes no trust hook. The profile lease already uses Jini's directory running lock.

JINI GAP: @jini-ai/desktop-host/electron/createElectronWindowLifecyclePort - native pre-close interception for an asynchronous shutdown drain - needed by apps/desktop/src/main/window.ts:29

JINI GAP: @jini-ai/desktop-host/electron/registerAppVersionBridge - main-frame sender validation with product refusal copy - needed by apps/desktop/src/main/app-version-ipc.ts:14

Verified these exports against the installed declarations and Jini's capabilities guide. `pnpm run lint:quick` and `pnpm run typecheck:quick` passed after preparing workspace declarations with tsrs.
