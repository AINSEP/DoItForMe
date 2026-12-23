# Agentic plugins

Portable manifests, skills, references, and MCP declarations. Vendor requests run in the plugin's stdio server. Do It For Me discovers bundles from their manifests and uses `extensions.difm` for host contributions such as guidance, task types, feed parsers, channel settings, and OAuth approval policy.

Bundled plugins can declare read-only chat tools or host-service methods. The host starts those methods from the installed revision and supplies secrets only for an explicitly connected channel or OAuth account. Skills and manifests contain no credentials. The host owns durable records, grants and approvals.

## Speech-to-text providers

A bundled agent plugin can contribute `extensions.difm.speechToText` with `adapter`, `origin`, `credentialTarget`, and `maxBytes`. Declare the target as an API-key credential card. `adapter` names a transcription provider the host takes from `@jini-ai/voice`; `deepgram` is the one wired today.

After a per-file approval, the desktop host reads the selected Library blob and gives its bytes, MIME type and the scoped API key to the provider. The provider returns `{ segments: [{ startMs, endMs, text }] }` with integer offsets in milliseconds, and an empty array for silence. The host validates and saves segments as WebVTT.
