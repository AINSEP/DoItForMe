# Jini spec: site logins in the vault + fill by reference (shared DIFM + OM)

Status: draft 1, 2026-12-04. Owner question: "should we have a password manager?" Answer from both apps: don't build one. Store the logins the AI creates in the Jini vault, and let password-manager providers plug in. Jini owns everything below. Hosts wire it up.

## 1. Credential kind `site-login` (in `@jini-ai/core/contracts/vault`)
- Meta (not secret): `origin` (normalized eTLD+1 plus any explicit subdomain), `username`, `label`, `createdBy: 'ai' | 'user' | 'provider:<id>'`, `createdAt`, `lastUsedAt`, `rotatedAt`, `notes?`.
- Sealed (secret): `password`, `totp?` (otpauth seed), `recoveryCodes?`.
- `isCopyableKind['site-login'] = false`. The secret is never copyable into chat or the clipboard by the AI.
- Lives in the existing `SecretsVaultService` and sealer. No new storage, and no OS keychain or Electron safeStorage (DIFM rule).

## 2. Generation (in `@jini-ai/platform/secrets`)
- `generateSitePassword({ policy? })` runs inside the host process using the CSPRNG. It defaults to 20 characters and a mixed character set, and can follow a site's rules (length, required classes, banned characters).
- `createSiteLogin({ origin, username, policy? })` generates the password, seals it and returns `{ loginRef }`. **The return value never includes the password.**

## 3. Fill by reference (the AI never sees the raw password)
- Tool `vault.fill_login({ loginRef | origin, target })`: the AI names *which login* and *which field*. The host decrypts it and hands it to the browser driver's fill port. The tool result carries only `{ filled: true, fields: ['username','password'] }`.
- Tool `vault.list_logins({ origin? })` returns meta only.
- `vault.fill_totp({ loginRef, target })` works the same way for 2FA codes.
- Redaction guard: any tool result, transcript or log line that contains a sealed value gets scrubbed (defense in depth).

### Browser-driver fill ports (all three must work)
| Driver | Who types | Notes |
|---|---|---|
| OM's Playwright profile | host, via `locator.fill` | in-process |
| Claude in Chrome | host-side fill through the app's own Chrome extension / native host (DIFM `tab.*`) | the AI's Claude in Chrome tools never receive the value |
| AINSEP | **host-side vault fill path** | AINSEP refuses to let the agent type into password fields by design, so the fill must come from the host, not the agent |

Port: `SiteLoginFillPort.fill({ tabRef, selector|fieldHint, value })`, implemented per driver by the host. Jini ships the contract plus the Playwright reference adapter.

## 4. Provider plugins (password managers)
- Capability `password-provider`: `list`, `get` (host-side only), `save`, `generate?`. **Never hard-coded in core.**
- First plugin: **Bitwarden/Vaultwarden** (open source, `bw` CLI or API, Android app so logins reach the phone). Others, such as 1Password and KeePassXC, can follow.
- When a provider is connected, `createSiteLogin` also saves to it (it's the source of truth, synced). The vault keeps a sealed cache for fills.

## 5. Approvals: owner decision needed
- OM (owner rule, 12-04): approval cards **only** for spend, post, send and delete. Account creation gets a card only when it costs money.
- DIFM's chrome-only brief currently lists "account change" too. **Align DIFM with the 12-04 rule?** (Recommended: yes, one rule across both apps.)
- Either way: CAPTCHAs, email or SMS verification, and OS or provider unlocks stay human-only steps. The AI says so in one sentence.

## 6. Hosts own
- Which plugins ship, the settings UI (DIFM: a "Logins" list with no reveal button for the AI, and a user-only reveal), parity entries for `vault.*` commands, and the playbook page.

## 7. Known weakness to fix in Jini
The DIFM key file (`app-vault-key.hex`) sits next to the database in userData, so a copy of userData opens the vault. Proposal: an optional master passphrase (via `passphrase-envelope`, scrypt) that wraps the vault key, unlocked once per session, with no keychain. That's required before the vault holds the user's own important logins rather than only AI-created throwaway ones.
