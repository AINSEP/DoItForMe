# @difm/mcp-oauth compatibility storage

OAuth protocol operations now run directly through published Jini OAuth in Extensions, and the
HTTP MCP connection uses the published Jini federation client. This package only exposes DIFM's
revisioned token vault port and SQLite adapter. The Desktop migration owns the table schema.

The adapter still reads and writes the original ciphertext, binding, workspace and associated
data in `mcp_oauth_vault`, including the `stdio:` namespace. The host supplies the file-backed
keyring and sealer. No platform keychain or Electron secure-storage bridge is used.
