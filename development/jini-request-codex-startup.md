# Jini request for Codex startup

## Isolate the native rollout store from the operator's home

With Jini 0.7.4 and Codex CLI 0.172.0 on macOS, DIFM's locked interactive turn stages a temporary `CODEX_HOME`. The generated config has only the run's Jini MCP bridge. The default `stageCodexHome` session hook links the operator's `sessions` and `archived_sessions` directories into that scratch home. Codex opens a fresh SQLite database there and runs a metadata backfill before emitting its first event. Each new scratch home repeats the work.

DIFM's real launcher with the owner's login reproduced **78.6 s, 47.6 s, and 51.4 s** from spawn to adapter initialization across three turns. A live process sample 15 s into the first launch showed `codex_rollout::decode_rollout_line`, `codex_rollout::metadata::builder_from_items`, and SQLite writes. On the same CLI and login, routing those two directory links to a scratch DIFM profile brought spawn to first stdout to **0.37 s, 0.54 s, and 0.56 s**. Both follow-ups resumed the same CLI thread. [Codex 0.172.0 state initialization](https://github.com/openai/codex/blob/rust-v0.172.0/codex-rs/rollout/src/state_db.rs)

Please expose the rollout store location or a first-class profile state policy on the host's Codex runtime options. Preserve separately configurable native credential access and per-run MCP delivery. A host-owned index also needs stable rollout paths across scratch-home changes and concurrent launches. Codex supports a separate `sqlite_home`, but the database can record paths through the temporary session symlinks. [Codex config definition](https://github.com/openai/codex/blob/rust-v0.172.0/codex-rs/config/src/config_toml.rs) · [Codex issue on symlinked rollout paths](https://github.com/openai/codex/issues/51934)

Cover this in a launcher regression check with a large operator archive, a locked bridge-enabled run and two resumed turns. Verify that operator rollouts are never opened in the isolated run, that the CLI thread ID survives, and that a registry command reaches the run-scoped bridge on a follow-up. Include profile restart and simultaneous launches in the state-policy test.
