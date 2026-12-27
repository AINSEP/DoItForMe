# Computer Use

Enable **Computer Use** under **Agent Plugins → Installed**. Open **Computer Use settings**, select **Cua Driver**, open the target apps, and use **Refresh app list**. Check the apps the assistant may use and select **Start computer control**. Grants apply to those running app instances for that session. **Stop** revokes the grants immediately. The desktop banner and global shortcut work independently of chat. A provider change ends the session.

## Cua Driver setup

**Settings → How the AI can act → Computer control** offers an optional DIFM-managed Cua Driver download. The Plugins page shows runtime disk use and can remove this download. You can also install the standalone driver using the upstream instructions. Use a driver exposing the current MCP API described in the [Cua Driver tools reference](https://cua.ai/docs/cua-driver/reference/mcp-tools). The adapter was written against the [0.71.1 source revision](https://github.com/trycua/cua/tree/ebc4ff72b3c4d87af8359548a1b18a70b42c00e8/libs/cua-driver). For standalone installations, the driver executable must be on the desktop host’s PATH. For development launches, PATH can also be set through the existing `DIFM_AGENT_PATH` setting. Sign in to a normal interactive desktop session. [Driver installation](https://cua.ai/docs/cua-driver/quickstart)

- **macOS**. In **System Settings → Privacy & Security**, allow **CuaDriver** in **Accessibility** and **Screen & System Audio Recording**. Relaunch the driver and DIFM when macOS requests it. Snapshot calls request AX data without a full screenshot. The host separately requests a small window thumbnail for auditing. Screen Recording permission is needed to record a thumbnail before input. [Driver permissions](https://cua.ai/docs/cua-driver/guides/permissions)
- **Windows**. Install the Windows `cua-driver.exe` release using the upstream instructions and run it as the signed-in desktop user. Open supported target windows at the same integrity level. UAC prompts, the lock screen, elevated windows and secure desktops require the owner. The adapter uses exact HWND and UI Automation targeting. Windows key and scroll capabilities are currently disabled because the supplied accessibility target is not enforced by those driver operations. [Driver installation](https://cua.ai/docs/cua-driver/quickstart)
- **Browser mode and Linux**. Settings and recent audit history are available in the browser app. Native control requires the macOS or Windows desktop app. Browser mode cannot provide the independent native overlay and OS shortcut.

## Engine setup

In a DIFM Claude Code or Codex chat, search for `computer`, describe a `computer.*` command and invoke it. The same host command handlers are available as stdio MCP tools named `computer_*`. Install Node.js 22 or later for the stdio entry. For a standalone Claude Code, Codex, OpenCode or agy session on the same machine, expand **External MCP configuration** and use the values for `command` and `args` to register a local stdio server named `computer-use`. The configuration is tied to the running DIFM desktop instance. Reopen the settings to refresh it after restarting DIFM.

- Claude Code accepts the displayed `mcpServers` entry in project MCP configuration. It also supports `claude mcp add --transport stdio computer-use -- node "<script>" --connection "<connection>"`. [Claude Code MCP](https://code.claude.com/docs/en/mcp)
- Codex accepts `codex mcp add computer-use -- node "<script>" --connection "<connection>"`. [Codex MCP](https://developers.openai.com/codex/mcp/)
- OpenCode v2 uses `mcp.servers.computer-use` with `"type": "local"` and `"command": ["node", "<script>", "--connection", "<connection>"]`. OpenCode v1 places the same entry directly under `mcp`. [OpenCode MCP](https://opencode.ai/docs/mcp-servers/)
- agy accepts the displayed `mcpServers` entry in its workspace `.agents/mcp_config.json`. Confirm discovery with `agy mcp list`. The DIFM in-app agy and OpenCode launchers keep their existing tool profiles. [Antigravity MCP](https://antigravity.google/docs/mcp?tab=cli)

The stdio entry uses a temporary loopback connection to the host with a per-process token held in a local owner file. The same session and app checks apply to both transports. The driver endpoint stays inside the adapter. A session grants the selected running app instances to local MCP clients configured by the owner.

## Host policy and audit

The assistant uses window-scoped accessibility handles. The host checks the grant and refreshes the window tree before input. It stops for protected screens and unclear controls. Submitting, sending, paying, signing in, entering a password, deleting, changing system settings, and completing CAPTCHAs belong to the user. The assistant can propose a handoff. The host stops and requires a new owner-started session before accepting more input.

The initial policy supports targeted text entry, navigation and eligible selection or scrolling controls on inspectable native surfaces. It treats web and embedded-web input, unknown controls, raw keyboard shortcuts and coordinate drags as manual steps. The driver still implements coordinate drag for the provider contract. Protected control detection uses native accessibility flags, roles, and visible labels. Application-specific behavior and opaque custom controls can exceed what accessibility exposes.

The audit log keeps operation, time, result and the name of the granted app in the local DIFM profile. Window actions record a small scoped screenshot when it is safe to capture one. Actions with no resolved window, protected screens and failed captures show **No window capture**. Input is refused when its audit thumbnail cannot be recorded. Tool arguments, typed text, and clipboard contents are excluded from audit metadata. Safe-window thumbnails can still show the app’s visible contents. The clipboard is system-wide and requires its own **Share once** consent.

## UI-TARS Desktop adapter

The UI-TARS Desktop choice is a disabled-capability stub. To implement it, add an adapter factory to `providers.mjs` that supplies the `ComputerUseDriver` contract from `@jini-ai/computer-use`. The adapter must enumerate stable app identities, revalidate window ownership, return structured accessibility rows and exact window captures, and accept cancellation on each method. Set a capability to true only when the provider can target that exact window and enforce the supplied handle. Keep raw desktop and provider tools behind the adapter. Map verified operations to the existing `computer_*` tools through the unchanged host command layer. UI-TARS Desktop’s screenshot-driven operator alone cannot supply the required accessibility and scoping guarantees. [UI-TARS Desktop source](https://github.com/bytedance/UI-TARS-desktop)

## Third-party notices

- **Cua Driver** is MIT-licensed, copyright 2025 Cua AI, Inc. The upstream license is included in [LICENSE-Cua.txt](LICENSE-Cua.txt). The plugin communicates with an owner-installed driver over MCP. [Driver Rust workspace license declaration](https://github.com/trycua/cua/blob/ebc4ff72b3c4d87af8359548a1b18a70b42c00e8/libs/cua-driver/rust/Cargo.toml)
- **UI-TARS Desktop** is Apache-2.0. The stub imports no upstream code or assets. [Included license](LICENSE-UI-TARS-Desktop.txt) · [Upstream license](https://github.com/bytedance/UI-TARS-desktop/blob/main/LICENSE)
