# Package smoke CI

The workflow builds the unpacked Linux desktop app on pushes to `main` and on manual dispatch. It checks `app.asar` for desktop runtime dependencies and recursively checks runtime dependencies declared by linked workspace packages.

- Cloud passed `pnpm run gates`, `pnpm run check:quick`, and `pnpm --filter difm-desktop run package --linux --dir --publish never`. The generated archive passed the dependency check.
- The regression test passed with a fake archive listing that omits `fflate` from the locations where the workspace can resolve it.
- The [baseline main test job](https://github.com/AINSEP/DoItForMe/actions/runs/50521299174/job/155887042684) passed 317 tests. This change adds one test to the regular suite. Cloud ran the new test in isolation.
