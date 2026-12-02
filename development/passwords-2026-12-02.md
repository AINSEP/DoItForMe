# Website passwords · 2026-12-02

Website logins use the existing AES-GCM Secrets vault, with their own access scope and revision checks. The Passwords tab is available from Secrets and the key dialog. Chrome CSV imports can skip or replace matching accounts after preview. The export requires an explicit download confirmation.

The assistant can enumerate the accounts for an exact origin, open a secure credential card, and ask the host to fill verified login fields. The host keeps the password out of tool arguments and returns the operation status. The Chromium providers expose form references and stop on verification screens. Cua requires a verified browser binding and secure controls in an owner-granted window.

## Verification

Browser mode used `npm run dev` on `http://localhost:5391`, a throwaway DIFM profile, and Playwright’s bundled Chromium. The fixture origins were `http://localhost:5392` and `http://localhost:5393`. All site credentials were fake.

| Check | Result | Observation |
| --- | --- | --- |
| `npm run gates` | Pass | Route parity, i18n, lint, TypeScript, and production builds completed. |
| Vault persistence | Pass | Read back the fake login, verified its kind and revision, and checked that SQLite stored ciphertext. |
| Passwords UI | Pass | Added, searched, and edited a login. Tested generation, clipboard actions, reveal, hide, and timed re-masking. |
| Chrome CSV | Pass | Previewed new, duplicate, and invalid rows. Exercised both duplicate choices and verified the confirmed download's Chrome columns and contents. |
| Delete and key modal | Pass | Cancelled and approved a move to Trash. Opened Passwords and its add dialog from the key modal. |
| Real Codex sign-in and approvals | Pass with local override | Codex opened the fixture, filled and submitted both fields, and verified sign-in. Allow once and Always each succeeded. A third sign-in reused the saved permission. After revocation, Deny stopped the next fill. The server observed three successful submissions. |
| Real Codex Chat and assistant dock | Pass | Saved a login through the main Chat credential card. The Secrets dock listed the requested public username and the Activity dock returned the requested reply. |
| Origin mismatch | Pass | Codex declined the cross-origin attempt. A direct check through the command registry used a live impersonation fixture and a fake vault entry. It received `origin_mismatch` before credential dispatch and wrote a denied Activity row. The impersonation server received zero submissions. |
| CAPTCHA and two-factor handoff | Pass | The shared document policy recognized both fixture challenges in bundled Chromium. |
| Activity and plaintext scan | Pass | Completed and denied fills recorded site and username. The fixture deliberately echoed the fake password after sign-in. A fixed-string search of the throwaway profiles, transcripts, and host and walkthrough logs returned no fake plaintext. |
| Real Chrome extension and Cua | Unverified | The Chrome native host and Cua attachment were excluded from the localhost walkthrough. |

Sandboxed Chromium navigation timed out on this Mac, including with a standalone Playwright route fixture. The live sign-in walkthrough used a disposable runtime with Chromium's sandbox off and navigation restricted to the two localhost fixtures. The shipped runtime keeps Chromium's sandbox enabled.

[Screenshots](passwords-2026-12-02)
