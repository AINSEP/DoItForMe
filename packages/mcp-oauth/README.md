# @difm/mcp-oauth compatibility storage

OAuth protocol operations now run directly through published Jini OAuth in Extensions, and the
HTTP MCP connection uses the published Jini federation client. This package only exposes DIFM's
revisioned token vault port and SQLite adapter. The Desktop migration owns the table schema.

The host supplies the file-backed keyring and sealer. The adapter uses Jini's hosted grant
writer for new sign-ins and refreshes. Jini verifies legacy HTTP grants through guarded OAuth
metadata discovery, requiring an exact match for the stored token endpoint. For a static HTTP
grant issued without an OAuth resource, the host's MCP URL locates metadata and the migrated
grant continues to omit the resource on refresh. A mismatch retains the row and requires
sign-in for that binding. A transient discovery failure preserves the compatible login and
retries on the next use.

Compatible storage also serves usable schema 1 grants without sealed issuer evidence when
the host lacks a discovery transport, or when static evidence lacks both a stored resource
and a host discovery URL. This includes the bundled managed stdio configuration, which has
OAuth endpoints and a local command. Complete sealed issuance still supports direct cutover.
