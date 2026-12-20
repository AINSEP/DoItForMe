# @difm/mcp-oauth compatibility storage

OAuth protocol operations now run directly through published Jini OAuth in Extensions, and the
HTTP MCP connection uses the published Jini federation client. This package only exposes DIFM's
revisioned token vault port and SQLite adapter. The Desktop migration owns the table schema.

The host supplies the file-backed keyring and sealer. The adapter uses Jini's hosted grant
writer for new sign-ins and refreshes. On use, legacy dynamic rows are verified through
guarded OAuth metadata discovery and resealed in place when the token endpoint matches
exactly. A mismatch retains the row and requires sign-in for that binding. A transient
discovery failure preserves the compatible login and retries on the next use. Existing
static grants without sealed issuance evidence continue through compatible storage.
