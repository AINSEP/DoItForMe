# Desktop MCP OAuth

`createMcpOAuth` composes Jini's browser authorization-code flow, PKCE, loopback receiver,
dynamic client registration and refresh operations for one trusted MCP resource per instance.
The host supplies the endpoint policy, fetch, browser opener, clock, entropy and vault. Open the
browser only from a trusted connect action. Use the bearer supplier only for the exact bound
resource, and call `forget` when the user removes that connection.

The `./sqlite` adapter uses the host's existing SQLite connection and Jini's authenticated
sealer. It writes only revisioned ciphertext to `mcp_oauth_vault`. The host owns the keyring
and supplies a stable workspace ID. A host with a shared credential vault can supply its own
implementation of the same port.

To move this into Jini, ship the composition alongside the existing OAuth and MCP federation
exports. Preserve the injected ports and add a vault adapter backed by the Jini vault repository
where the host already uses it. Add a host-supplied client identity and redirect receiver for
providers that require Client ID Metadata Documents.
