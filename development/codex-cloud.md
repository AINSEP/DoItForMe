# Codex Cloud for Do It For Me

Use the **DoItForMe** environment for `AINSEP/DoItForMe`. Select Node 24,
set the environment setup command to `bash scripts/codex-cloud-setup.sh`,
and enable internet during setup. Leave the secrets list empty. Setup installs
the locked dependencies and pinned Chromium, then builds the browser host.
Enable internet during the task only if its scenarios need it.

Run AI or stress evals only at the owner’s or coordinator’s request. This
headless command starts DIFM and runs the 16 multi-turn cross-section workflows
in one batch with the usual tool, approval and outcome checks.

```sh
JINI_EXTERNAL_DRIVER=1 corepack pnpm run evals --skip-build --stress --page workflows --batch-size 20
```

Run the command from the repository root. Keep it running while the Codex Cloud
agent handles model requests through Jini’s published `external-driver` runtime.
The task uses the owner’s Codex Cloud profile and needs no CLI model login,
model API key or CI secret. Use Jini’s published driver protocol. The eval runner
reports `external-driver runtime not installed; needs the next @jini-ai release`
until the workspace pins a Jini release that includes it.

The runner logs the artifact directory and writes per-case results under
`development/evals/`. Use the
[cloud task prompt](codex-jobs/ai-tests-cloud-1218.md) to file the report.
A CI run must be explicitly dispatched and have a compatible driver available.
Push-triggered CI runs the separate deterministic checks.
