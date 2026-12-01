# DIFM encrypted secrets live check · 2026-11-30

## Tovu reference

I read the maintainer's `docs/secrets-from-tovu.md` first. I reviewed the Jini SQL vault adapter and CAS service, AES-GCM sealer and HKDF keyring, credentialed-request and OAuth code, and the Tovu credential inventory, plugin connect tools, and desktop authentication source. Tovu's `fake-test-site` boot on ports 3002, 5175, and 4321 stopped at unknown applied migration `0050_ledger_actor_kind`. I stopped the Tovu supervisor and child by PID. No test credentials were created there.

## DIFM behavior

- Administration → Secrets shows the saved label, masked last four characters for values of at least 12 characters, and associated MCP servers or plugins. Add, rotate and delete use trusted main-frame IPC. Secret values travel from the masked field to main and are cleared from the form on submit.
- Jini's vault writes AES-256-GCM envelopes to `app.db` with row-bound AAD and compare-and-swap revisions. DIFM verifies every new seal by opening it before persisting it. The root key is `secrets-master.hex` in userData or the `DIFM_SECRETS_MASTER_KEY` startup override. The HKDF salt is permanently `doitforme/secrets-vault/v1`.
- HTTP servers resolve their assigned reference for each request and send the value as a bearer token. Stdio servers resolve the reference when starting a child and inject the value into the assigned environment variable. Rotate and delete close affected connections. Check connection reopens a session with the current reference. Configured references are foreign-key-backed.
- Secret chat cards use Jini's MCP-UI secret-card lifecycle. DIFM projects its host-owned card to a native password field and routes its answer through IPC to the active exchange. A granted HTTP tool can use this path by declaring an optional string `credentialId` with `"x-difm-credential": "bearer-token"` and returning an error with `structuredContent: { difmElicitation: { kind: 'bearer-token' } }`. The UI names the configured origin. A read-granted call resumes once with the saved reference. A write-granted call returns a reference and requires a separate invocation.
- The `credential_save` chat tool accepts an enabled agent plugin's ID and declared API credential target or bearer-auth MCP server name. Plugin API cards with a single key field store a plugin reference. Declared bearer cards store a connection reference. These paths accept only identifiers from the model.

## Live method

The Playwright `_electron.launch` run loaded the built desktop entry with an explicit `--user-data-dir` under `/tmp` and checked Electron's resolved userData against that path. The temporary launcher pinned the agent lookup to a Claude CLI wrapper with fake provider authentication and the loopback provider URL. Both fixtures used ephemeral loopback ports. Earlier bring-up attempts selected installed CLIs before the launcher and runtime picker pinned the loopback run. The only card value entered in those attempts was fake, and its echo reached the agent masked.

The local server is [secrets-mcp.mjs](stress/fixtures/secrets-mcp.mjs). It accepts two SHA-256 digests on the command line and prints the allocated port. The [local model fixture](stress/local-fixture.mjs) calls the granted tool when the chat prompt is `FIXTURE_MCP <server-id> fixture_use_secret`. The MCP fixture checks the bearer against the digests, checks that the argument is a UUID, remembers that reference for the rotation call, and deliberately echoes the fake value. The model fixture reports success only when the exact-secret redaction marker replaces that echo.

## Evidence

| Check | Observation |
| --- | --- |
| Chat card and tool dispatch | Playwright submitted the fake key through the masked MCP-UI field. The provider received the UUID and a redacted echo. The remote tool authenticated using the fake bearer. |
| On-disk storage and decryption | `app.db.secrets_vault` held `aes-256-gcm`, a 12-byte nonce and a ciphertext/tag envelope. `mcp_secret_refs.secret_id` matched the vault row. A separately opened vault service compared the decrypted value in memory and reported equality. |
| Master key | The generated file contained exactly 64 hex characters and had mode `0600` on macOS. The automated suite exercised rejection of a malformed override, stale revisions and a swapped ciphertext. |
| Masking and usage | Secrets listed only the masked suffix and `Used by MCP · Secrets fixture`. Screenshot OCR recognized the card title and suffix but found no full fake key. |
| Rotation | Revision advanced from 1 to 2. The nonce and ciphertext changed. The reference stayed the same and the tool authenticated with the rotated key after Check connection. |
| Delete and manual add | Delete removed the vault row and its MCP reference. The removed reference resolved to no value. The Settings add form saved another fake value and returned its masked suffix. |
| Installed-plugin card | Installed and enabled a synthetic agent plugin through the desktop bridge. Its published API-key card opened in chat. Playwright submitted a fake key, and the service comparison, `plugin_secret_refs` row, masked suffix and `Used by Plugin` entry all matched. |
| Plaintext search | Fixed-string binary searches with `rg -a -l --hidden --no-ignore -F` found zero matches for the entered keys while rows were present and after shutdown. The scan covered `app.db`, `chats.db`, sidecars, JSON, logs and the PNG files. |


The successful checks ran on macOS 13.7.5 with Electron 43.8.13. The renderer and main builds and typechecks passed through `npm run gates`. All 32 tests passed, including stale-write, row-swap, rollback, malformed-key and short stdio error redaction checks. Vite reported the existing large renderer chunk warning. Windows runtime validation was outside this run.

### Screenshot SHA-256 hashes

- Masked chat field · `c04f1016f1506a9924fa6a2d630f7803efc5cf4ccbe2c45b6040384514cf275d`
- Masked Secrets inventory · `17a869902cbd71b5f790be7e9844aabad9050cf75dd793812bcc44ca99d27b85`

Playwright closed the isolated app. I checked that the Electron and fixture PIDs were gone, made the temporary installed fixture's read-only directory writable, and removed the profile, screenshots and temporary launcher.
