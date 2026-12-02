# Codex Cloud for Do It For Me

There is only one cloud environment: **"Tovu Build"**. Add this repo to it; don't create a new one.

In chatgpt.com/codex → Settings → Environments → "Tovu Build":
1. Repositories: add `AINSEP/DoItForMe`. If it isn't listed, grant the ChatGPT GitHub app access to the AINSEP org first.
2. Setup script (for this repo): `bash scripts/codex-cloud-setup.sh`
3. Node version: 22 (needs >= 22.18).
4. Secrets: none. Packages come from the public npm registry.
5. Internet access: on during setup. On during the task only if a test needs it.

First cloud task: run `npm run gates`, `npm test` and `npm test --workspace @difm/pdf`, then the stress fixtures under `development/stress/`. Report pass/fail in `development/cloud-run-<date>.md`.
