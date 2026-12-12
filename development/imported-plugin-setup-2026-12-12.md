# Imported plugin setup on 0de64c4a

The GitHub-style portable API and source-control cards already parsed on
main. The installed row showed only the first instruction group, the file
inspector omitted setup, and one unavailable server could hide unrelated
OAuth requirements. A Tavily-style MCP declaration with a bearer placeholder
and a client label produced a null configuration before inventory discovery.

Root: The app discarded the bearer requirement at import and filtered
distinct requirements together when presenting setup.

The importer recognizes a single HTTPS bearer placeholder with an optional
client label. It stores the validated endpoint and bearer requirement only.
It never evaluates the placeholder or forwards custom headers. Literal
tokens and unsupported header sets remain unavailable. Existing records
stored with null configuration require re-import to parse the declaration.
No new action was added. The existing API Keys, plugin connection, and
registry commands own credential entry and status.

## Offline checks

- Five targeted unit tests passed for manifest parsing, unsupported headers,
  per-account setup, revoked access, and translated list and inspector text.
- Imported two synthetic ZIPs into a disposable Linux Electron profile.
  The list and inspector showed both GitHub-style labels and one Tavily-style
  key. Saving each fixture key cleared only its requirement, including in
  the open inspector. Removing a reference restored its instruction.
- Invoked plugin.list, plugin.describe and plugin.listLocal handlers against
  the same synthetic inventory. All returned matching requirements for
  missing, saved, connected and invalid states. Neither the rendered summary
  nor the command results contained the fixture value.
- Checked the vault projection with an in-memory database. Missing, malformed
  and dangling references required setup. A matching summary cleared it.

No provider calls, real credentials, OAuth flows or live AI turns were used.
These checks cover setup discovery and recovery. They do not establish
remote service compatibility or support for source-control operations.
