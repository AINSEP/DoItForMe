# Write an Agent Plugin

An Agent Plugin can give the assistant skills and connect it to an MCP server. Start with the [status example](../development/examples/status-extension/). It lives under `development/`, outside the bundled plugin catalog.

```text
status-extension/
  plugin.json
  mcp.json
  server.mjs
  skills/
    read-example-status/
      SKILL.md
```

## Describe the plugin and skill

Put `plugin.json` at the package root. Use the canonical `https://agent-plugins.org/schemas/1.1.0/plugin.schema.json` value for `$schema`. Set `name` to a unique ID of 1–64 lowercase letters, digits, hyphens or periods. Start and end with a letter or digit and avoid consecutive delimiters. The loader also recognizes `version`, `description`, `author`, `license`, `keywords` and `extensions`. Use strings for version, description and license, a string or an object with `name`, `email` and `url` for author, and a list of strings for keywords. Unknown top-level fields are ignored with a warning. `extensions` is an object for supported host metadata. Use a version such as `1.0.0` so users can review updates.

Add `skills/<skill-name>/SKILL.md` with YAML front matter containing `name` and `description`, then write the steps the assistant should follow. Use the skill name in both the folder and front matter. See the [example skill](../development/examples/status-extension/skills/read-example-status/SKILL.md).

## Connect a read-only tool

Put `mcp.json` at the package root and use the matching `1.1.0/mcp.schema.json` identifier. Each entry in `mcpServers` names a server and describes how to connect. The example uses `type: "stdio"`, `command` and `args` for an already available local executable. A hosted server uses `type: "streamable-http"` and `url`. Use an HTTPS URL, or HTTP on loopback during local development. Keep credentials, queries and fragments out of the URL. For imported stdio connections, leave `cwd` and `env` unset. The desktop launches the chosen executable, so use an absolute script path in its arguments when running a script from your checkout.

`mcp.json` connects the server. Implement the tool and advertise its schema and `readOnlyHint: true` on the server, as in [server.mjs](../development/examples/status-extension/server.mjs). Once connected, select **Allow read** for `read_status` under **Connectors → External MCP**. For a tool that changes something, advertise `readOnlyHint: false` and set `destructiveHint: true` if it can destroy data. The person must grant **Allow writes** for that tool. Assistant write calls still require approval for the specific action and arguments. Declining or cancelling approval prevents the call.

Keep secrets out of the package and tool arguments. For a plain connection, save the secret in **Secrets**, then select it on the connection in **Connectors → External MCP**. For HTTP, the host sends it as a bearer token. For stdio, enter the environment variable name the server expects. The host passes the selected secret in that variable when it launches the process.

## Install and test

In the desktop app, open **Agent Plugins → Add a plugin**. Choose or drop the folder containing `plugin.json`, or choose a ZIP with the same files at its root. If the author gave you a download address, download the ZIP first and select it here. If they gave you an MCP server address, use **Connectors → Add connector** and enter the server URL. That connects the tools directly. To install the skills as well, use the folder or ZIP.

Review the files, then select **Install**. For the example, install the checkout's pinned dependencies first. Set the first `args` entry in a copy of `mcp.json` to the absolute path of `server.mjs` in the checkout before uploading the folder or ZIP. The server imports the workspace's installed MCP package. On the installed plugin row select **Run and connect**, grant `read_status` read access, and ask the assistant to read the example status. The tool returns `ready`.

From the repository root, run the two focused checks below. For your own extension, reuse the example test's call to the app's upload preview so you exercise the same validation as the folder picker.

```sh
pnpm run build:workspaces
node --conditions=@difm/source --import tsx --test development/examples/status-extension.test.ts
```
