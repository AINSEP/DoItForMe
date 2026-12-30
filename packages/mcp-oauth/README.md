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

For managed stdio, the bundled declaration supplies the trusted issuer. Jini verifies the
exact issuer and sealed token endpoint against its authorization-server metadata, with an
OIDC metadata fallback when the first document is missing. The migrated grant continues
to omit the resource on refresh. The same per-binding mismatch and retry behavior applies.

Compatible storage serves usable schema 1 grants deferred by
`OAUTH_GRANT_DISCOVERY_UNAVAILABLE` and usable schema 1 grants without sealed issuer
evidence when no discovery transport exists, or when static evidence has no resource,
discovery URL, or configured issuer. Complete sealed issuance still supports direct cutover.
