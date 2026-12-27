# Local macOS package signing

The macOS configuration at `origin/main` commit `119c48b3` leaves the identity unset. The pinned electron-builder 26.18.0 skips signing when it finds no identity. The native notification bridge reports Electron's `notification.native.show` errors. The packaging hook addresses the unsigned bundle reported with auto-discovery disabled. Both Jini capability indexes were checked for a macOS packaging or signing entry. [Identity option in 26.18.0](https://cdn.jsdelivr.net/npm/app-builder-lib@26.18.0/out/options/macOptions.d.ts)

The hook relies on the order in 26.18.0. `MacPackager.sign` signs with the resolved identity and awaits configured notarization before returning. `MacPackager.signApp` returns true even when `sign` returns false for a missing identity, so `PlatformPackager.doSignAfterPack` then emits `afterSign` before artifact creation. The hook respects electron-builder's signing guard and runs ad-hoc signing only when `codesign --display` identifies an unsigned local bundle. Developer ID bundles keep the signature already applied by electron-builder. [MacPackager](https://cdn.jsdelivr.net/npm/app-builder-lib@26.18.0/out/macPackager.js) · [PlatformPackager](https://cdn.jsdelivr.net/npm/app-builder-lib@26.18.0/out/platformPackager.js) · [Notarization handling](https://cdn.jsdelivr.net/npm/app-builder-lib@26.18.0/out/mac/MacTargetHelper.js)

The focused test passed on Linux and the installed builder resolved the hook from the packaging configuration. Actual macOS signing, notarization and notification delivery cannot be verified on Linux.

## Linux checks

- Node 24, pinned pnpm, the frozen-lockfile install, the CI workflow guard, the React hook guard, gates, guard fixtures, and the pre-push quick check passed.
- The headless dependency and FFmpeg install steps failed because the runner has no privileged APT access. FFmpeg was already installed.
- Both pinned Chromium installs failed because the download was blocked. The full test suite ran all batches and reported 1,978 passes and 14 failures from the missing executable. A targeted retry with system Chromium passed all 10 tests in the fixtures that support an executable override.
- The initial tool-coverage invocation failed because Xvfb was missing. The retry with a workspace-local Xvfb and the existing system Chromium passed. It covered all 562 executable tools.
- The actions cache and artifact upload steps require GitHub Actions and are pending a ready PR.
