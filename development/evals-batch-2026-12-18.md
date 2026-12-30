# Eval batch session handoff

- The eval runner defaults to 20 cases per compatible launch profile. It records
  each case’s batch, position, session and reset result. A failed reset or crashed
  host or page causes the next case to start with a fresh profile.
- The browser app and Jini runtime stay alive across clean resets. The
  Calendar-disabled comparison and AINSEP fixture each keep their own isolated
  companion session when their launch profile requires one.
- Codex Cloud setup installs the locked dependencies and Chromium and builds
  the web host. The task prompt uses the 16 cross-section workflow cases.

`pnpm exec oxlint -c .oxlintrc.json evals` exited successfully. Tests, evals,
typechecks, builds and installation were outside this local verification.
The published Jini runtime in this checkout lacks `external-driver`. The runner
reports that the next Jini release is required. Cloud execution and live reset
behavior remain unverified.
