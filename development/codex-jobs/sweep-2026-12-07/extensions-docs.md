# Wave 2 slice review: Extensions, Documents, Admin, Views-Design, Notes-Office, Library-Media

Range `bc7baabc..4c94a688` on `codex/refactor`. Read-only review of git history.

Each moved file was compared with the parent of its feature's extraction commit:
- Extensions: `939ee60f^`
- Documents: `a72bfed5^`
- Admin: `3cd7606c^`
- Views-Design: `438a3030^`
- Notes-Office: `ff5d5ee3^`
- Library-Media: `8925839f^`

Files changed again on main were also compared with `92c56c21`.

**Totals:** critical 0, high 0, medium 0, low 2. Five unverified suspicions.

## Findings

### L1 (low): a symlink loop or EPERM inside a skill folder now fails the whole local skill listing
- **Where:** `features/extensions/src/adapters/skills/file-policy.ts:92-93` (at 4c94a688). The caller is the `listLocal` filter in `features/extensions/src/tools/skills/access.ts` (around line 63).
- **Was / now:** the old code (`apps/desktop/src/main/skills/...` at `939ee60f^`) caught every `realpathSync.native` error and returned `false`, which hid that entry. The new catch returns `false` only for `expectedMissing` (ENOENT/ENOTDIR/EACCES) and rethrows everything else.
- **Scenario:** an imported skill directory holds a self-referencing symlink (ELOOP), or a file that macOS TCC blocks (EPERM).
  - Listing local skill files now throws for the whole list.
  - Before, only that one entry was hidden.
  - The user and the AI cannot list or use any other file in that skill.
- **Introduced in:** `939ee60f` (Extract Extensions).
- **Fix:** in this visibility predicate, treat ELOOP, EPERM and ENAMETOOLONG as "not visible" too. Either add them to the catch, or report the error and return `false` instead of rethrowing.

### L2 (low): one unreadable PATH entry now breaks skill command detection
- **Where:** `features/extensions/src/adapters/skills/compatibility.ts:18-24`. `isExecutable` rethrows any error that is not `expectedMissing`. It is called in the PATH loop at line 35.
- **Was / now:** the old version treated any stat/access failure as "not executable" and moved on to the next PATH entry.
- **Scenario:** a PATH directory triggers ELOOP, EPERM or ENAMETOOLONG (for example, a broken symlinked toolchain dir or a TCC-protected folder).
  - `findSkillCommand` / `checkSkill` throws.
  - The skill shows as failed or incompatible, even when the binary exists in a later PATH entry.
- **Introduced in:** `939ee60f`.
- **Fix:** in the PATH probe, return `false` for every errno-style error (`error.code` is set), optionally reporting it. Rethrow only non-errno errors.

## Unverified suspicions (not proven to fail)

1. **`features/extensions/src/adapters/plugins/bundled-catalog.ts` and `search-metadata.ts` (`939ee60f`):**
   - Catches were narrowed to `expectedMissing`, so unexpected read or parse errors now propagate.
   - One malformed or unreadable bundled plugin file could fail the whole plugin search or catalog, where before it skipped that plugin.
   - I did not confirm whether a caller catches this higher up.
2. **`features/admin/src/adapters/command-activity.ts:32` `readCall` (`3cd7606c`):**
   - Now rethrows errors that are not SyntaxError or TypeError (for example AbortError or a custom parse error).
   - Before, it returned `{}`.
   - I did not confirm whether any input path can raise anything other than SyntaxError or TypeError there.
3. **`features/extensions/src/adapters/mcp-oauth-session.ts` (`b41befd5`, moved to Jini `beginAuthorizationCode`):**
   - Jini throws on reserved `extraAuthorizationParams` (`resource`, `scope`, `state`, ...). The old `@difm/mcp-oauth` code silently skipped them.
   - Today's only declaration (Gmail: `access_type`, `prompt`) is unaffected.
   - A future plugin manifest that sets a reserved key would fail OAuth at sign-in instead of being ignored.
4. **External MCP tools in `features/extensions/src/tools/integrations.ts`:** I did not trace every app call site to confirm it supplies the `credentialCall`/vault port. The report says the Vault bridge provides it.
5. **`scopedOfficeCommand` and the Sheets tools drop the `ToolInputError` wrap (`features/notes-office/src/tools/scope.ts`, `ff5d5ee3`; `features/documents/src/tools/sheets/tools.ts`, `a72bfed5`):**
   - Plain Errors are still mapped to `ToolInputError` by `surfaceTool`/`commandError` (`apps/desktop/src/main/commands/mcp.ts`, `tool-errors.ts:40`), so MCP callers keep the message.
   - Not checked: whether any non-MCP chat path, such as the Codex/agy bridges, relies on `ToolInputError` specifically. The Sheets 460-character truncation also disappeared.

## Checked and found equivalent (no finding)

### Extensions
- Moved files:
  - Skill imports, access, service and source.
  - Plugin invoke, scoped controls, packages, registry, install, auto-runs, control store, layers, bundled stdio, contributions.
  - Fast-API executor, external MCP store/credentials/connection.
  - Integrations IPC.
- **Grants and scoping:** the same allowlists, exact-file/executable revision checks, owner-approval risk mapping and `chatRun` principal/abort enforcement.
- **Retired plugin:** the retired FFmpeg id is excluded or rejected as intended.
- **Secrets:**
  - Plugin key resolution failure now throws a fixed message, "Could not unlock the plugin API key."
  - Reporters go to `diagnostics.record`, which exports only redacted frames (`safeException` + `redactSecrets`/`redactPii`) and persists only id, operation and code. No key logging was found.
  - No keychain or safeStorage use.
- **`page.pluginAccess`:** moved byte-for-byte (`features/views-design/src/tools/views/plugin-page-access.ts`). Same strict input, digest regex, external risk for the AI, approval text, and the `enabled` check before granting.
- **OAuth loopback:** the guard override passes only the exact loopback `redirectUri`. The `authorize`/`bearer`/`forget`/`close` session logic is unchanged.

### Documents
- **PDF access:** `tools/pdf/access.ts` keeps the same visibility rules (shared, approved/active grants, pdf-draft or attached) through the injected `visibleItem`.
- **Equivalent moves:** pdf-library, sheets-service and signing are equivalent. The document library still stages with the size limit.
- **Slides:** the `setWorkspace` guard and export still go through `saveOfficeExports`.
- **Slide capture (`10990f3a`/`609f2c25`, Jini `createElectronRenderService`):**
  - The request filter still allows only data: and about:blank (via allowedOrigins).
  - Permissions are denied and navigation is blocked.
  - PDF renders at scale 1 (no zoom).
  - PPTX uses scale 2 screenshots, which matches the old `deviceScaleFactor`.

### Admin
- **Backups:** service and restore only add reporting.
- **Records store:** helpers moved verbatim. The transaction uses the storage helper, and all callers are synchronous.
- **Trash:** the failure copy hides errno text.
- **Settings sections:** all ids are still contributed.
- **Activity:** run-activity, command-activity id resolution and tool-activity DDL moved to migration `0003`.

### Views-Design
- **Store, design store and embedded store:** the BEGIN/COMMIT and SAVEPOINT code was replaced by `transaction(...)` with the same mode. Callers are synchronous.
- **Embedded documents and exports:**
  - `validateDocx` is injected through `composition/bridges/views-editor-io.ts`.
  - The image loader (`readExportImage` in `apps/desktop/src/main/views/embedded.ts:126`) keeps the 2 MB library-image limit and the note-image fallback.
- **Sheets, tailwind, plugin page runtime:** embedded-sheets now receives `emptyWorksheet` by injection. Tailwind only adds font reporting. The plugin-page-runtime grant logic is unchanged.

### Notes-Office
- **`doc.save` / `doc.export` local branches:** still reject non-user actors.
- **`doc.import_files`:** still uses `visibleItem` with workspace grants for the AI.
- **Office list/create/open/rename/duplicate/trash:** still require an active chat and matching kind. `open` now also rejects trashed items, which is stricter.
- **Word process:** only the type moved. The web host still forks with an empty env and IPC only.

### Library-Media
- **Scoped tools:** `tools/scoped.ts` changed only its error copy, through `catalogMediaCommandFailure`, which passes `error.message` through.
- **File reader:** `adapters/file-reader.ts` uses Jini file-processor with `roots: {}` and resolves only the single visible item. Size limits are in place.
