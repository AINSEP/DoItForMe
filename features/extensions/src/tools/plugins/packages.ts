import { revisionBinding, namedReview, trashReview, CommandRefusal } from '@difm/commands';
import { z } from 'zod';
import { maxPackageBytes, packageFile, packageId, packageServer, pluginFamily, pluginImprovement, pluginNotes,
  pluginControlRequest } from '@difm/contracts';
import { emptyInput, jsonOutput, command, nativeOutput, type DesktopRegistry } from '../commands.ts';
import type { ExternalMcp } from '../../adapters/external-mcp.ts';
import type { ScopedControls } from '../../adapters/plugins/scoped-controls.ts';
import type { PluginPackages } from '../../adapters/plugins/packages.ts';
import type { PluginSetup } from '../../adapters/plugins/setup-status.ts';

type Ports = { registry: DesktopRegistry; packages: PluginPackages; mcp: ExternalMcp; changed: () => void; scoped?: ScopedControls };
export function bindTogglePlugin({ packages, mcp, changed, scoped }: Omit<Ports, 'registry'>) {
  return async (input: { id: string; enabled: boolean }) => {
    await packages.toggle(input);
    if (!input.enabled) {
      scoped?.invalidate(input.id);
      mcp.disconnectPlugin(input);
    }
    changed();
    return input;
  };
}

const upload = z.strictObject({ family: pluginFamily, bytes: z.instanceof(Uint8Array).refine((bytes) => bytes.length > 0 && bytes.length <= maxPackageBytes) });

function registerPackageReads({ registry, packages, setup }: Ports & { setup: PluginSetup }) {
  registry.register(command({ output: jsonOutput, id: 'plugin.listLocal', input: emptyInput, risk: 'read', uiOnly: true,
    description: 'List local installed plugin records and setup issues for the desktop renderer.\nUse when: Called by the desktop Plugins UI to load installed plugin metadata, MCP servers, and setup items.\nDon\'t use when: Acting as the chat assistant — this command is UI-only; use plugin.list or plugin.searchLocal instead.\nArguments: None (empty object {}).\nReturns: Array of InstalledPackage records each extended with setup (PluginSetupItems[]).\nSide effects: None (read-only).\nFails when: Throws CommandRefusal with code HUMAN_REQUIRED if called by the agent, INPUT on unexpected arguments, or UNAVAILABLE if disabled.\nKeywords: local plugins, installed packages, plugin setup status. Examples: "Show installed plugin records in the UI"; "Load local plugins with setup issues".', apply: async () => {
      const plugins = packages.list();
      const issues = await setup(plugins);
      return plugins.map((plugin) => ({ ...plugin, setup: issues.get(plugin.id) ?? [] }));
    } }));
  registry.register(command({ output: jsonOutput, id: 'plugin.file', input: packageFile, risk: 'read', uiOnly: true,
    description: 'Read a file from an installed plugin package for the package inspector.\nUse when: Called by the desktop UI package inspector to view a specific file inside an installed plugin.\nDon\'t use when: Acting as the chat assistant — this command is UI-only; use plugin.readFile instead.\nArguments: id (required pluginId), file (required relative file path, 1–512 chars).\nReturns: File content string.\nSide effects: None (read-only).\nFails when: Throws CommandRefusal with code HUMAN_REQUIRED if called by the agent, INPUT on invalid arguments, Error if the plugin or file is unavailable, or UNAVAILABLE if disabled.\nKeywords: inspect plugin file, open package file, view plugin source. Examples: "Open a file in the plugin inspector"; "Read a package file from an installed plugin".', apply: packages.file }));
  registry.register(command({ output: jsonOutput, id: 'plugin.layers', input: packageId, risk: 'read', uiOnly: true,
    description: 'Read local overrides, plugin notes, and task data counts for an installed plugin in the inspector.\nUse when: Called by the desktop Plugins UI inspector to view a plugin’s local overlay layers and stored task counts.\nDon\'t use when: Acting as the chat assistant — this command is UI-only; use plugin.readNotes or plugin.describe instead.\nArguments: id (required pluginId).\nReturns: PluginLayers object { overrides: [{ file, base, content, upstream, conflict }], notes, data: [{ typeId, label, installed, count }] }.\nSide effects: None (read-only).\nFails when: Throws CommandRefusal with code HUMAN_REQUIRED if called by the agent, INPUT on invalid id, Error if the plugin is unavailable, or UNAVAILABLE if disabled.\nKeywords: plugin overlays, plugin local overrides, package layers. Examples: "Inspect local overrides and notes for a plugin"; "Show data counts for an installed plugin".', apply: packages.layers }));
  registry.register(command({ ...nativeOutput, id: 'plugin.previewUpload', input: upload, inputSchema: {
    type: 'object', required: ['family', 'bytes'], properties: { family: { enum: ['agent', 'regular'] }, bytes: { type: 'string', contentEncoding: 'binary' } },
  }, risk: 'local-reversible', description: 'Preview a user-selected plugin ZIP archive before installing it.\nUse when: Called by the desktop UI after the user picks a plugin ZIP file to inspect its manifest and files before installation.\nDon\'t use when: Acting as the chat assistant — this command is UI-only; use plugin.search or plugin.prepareInstall for catalog plugins instead.\nArguments: family (required: "agent" or "regular"), bytes (required non-empty Uint8Array up to 32 MB).\nReturns: PackagePreview { id, name, version, family, token, update?, files } (full file contents for user callers; up to 100 relative paths plus fileCount for non-user callers).\nSide effects: Stages the uploaded archive temporarily to generate an install token. Does not install or enable the plugin.\nFails when: Throws CommandRefusal with code HUMAN_REQUIRED if called by the agent, INPUT on invalid family/bytes, Error if a package operation is already in progress or the archive is invalid, BUSY while undoing, or UNAVAILABLE if disabled.\nKeywords: preview plugin zip, inspect uploaded package, review plugin archive. Examples: "Preview this plugin ZIP before installing"; "Inspect the files in an uploaded plugin package".', apply: async (input, caller) => {
    const { files = [], ...preview } = await packages.preview(input);
    // File contents are for the person's review modal; the agent gets the names only.
    return caller.actor === 'user' ? { ...preview, files } : { ...preview, files: files.slice(0, 100).map(({ relativePath }) => relativePath), fileCount: files.length };
  } }));
}

function registerNotesWrite({ registry, packages }: Pick<Ports, 'registry' | 'packages'>, revision: (input: { id: string }) => string) {
  registry.register(command({ output: jsonOutput, id: 'plugin.saveNotes', input: pluginNotes, risk: 'local-reversible',
    // Saving blank notes moves the existing notes to Trash, so only that call by the assistant asks.
    riskFor: (input, { actor }) => actor === 'agent' && !input.content.trim() && packages.enabled(input) && packages.notes(input)
      ? 'destructive' : 'local-reversible',
    approvalBinding: revisionBinding('1', 'plugin.saveNotes', pluginNotes, (input) => JSON.stringify([revision(input), packages.notes(input)])),
    approval: (input) => trashReview('plugin notes', `Notes of ${packages.get(input).name}`),
    description: 'Replace a plugin’s local notes with new content (or, after owner approval in chat, move existing notes to Trash if content is blank).\nUse when: Updating or clearing personal notes stored for an enabled plugin after reading existing notes via plugin.readNotes.\nDon\'t use when: Reading existing notes without changing them — use plugin.readNotes instead; overriding a plugin’s prompt file — use plugin.saveImprovement instead.\nArguments: id (required pluginId from plugin.list), content (required string up to 16,000 chars; whitespace-only moves existing notes to Trash after owner approval in chat).\nReturns: Undefined/null on success.\nSide effects: Overwrites the plugin_notes entry in SQLite (or moves it to Trash if blank). Does not alter plugin package files or tasks.\nFails when: Throws CommandRefusal with code INPUT on invalid arguments or if called by the agent for an unavailable/disabled plugin, Error if the plugin does not exist, BUSY while undoing, or UNAVAILABLE if disabled.\nKeywords: save plugin notes, edit plugin memo, update package notes. Examples: "Update my notes for the travel plugin"; "Clear the saved notes on this plugin".', apply: (input, caller) => {
      if (caller.actor === 'agent' && !packages.enabled(input)) throw new CommandRefusal('INPUT', 'This plugin is unavailable or disabled.');
      packages.saveNotes(input, caller);
    } }));
}

function registerPackageWrites({ registry, packages, mcp, changed, scoped }: Ports) {
  const revision = (input: { id: string }) => {
    const { root, digest, version, enabled } = packages.get(input);
    return JSON.stringify([root, digest, version, enabled]);
  };
  registry.register(command({ output: jsonOutput, id: 'plugin.connect', input: packageServer, risk: 'external', approvalBinding: revisionBinding('1', 'plugin.connect', packageServer, revision), uiOnly: true,
    description: 'Connect an MCP server declared by an installed plugin.\nUse when: Called by the desktop Plugins UI when the owner connects a plugin’s configured MCP server.\nDon\'t use when: Acting as the chat assistant — this command is UI-only; use integration.list or integration.check for external integrations instead.\nArguments: id (required pluginId), server (required server name, 1–128 chars, from the plugin’s mcpServers list).\nReturns: Connection result from the external MCP adapter.\nSide effects: Initiates an external connection to the plugin’s MCP server (external risk with revision-bound approval when required).\nFails when: Throws CommandRefusal with code HUMAN_REQUIRED if called by the agent, INPUT if arguments are invalid or the server configuration is unavailable, CHANGED if plugin revision changed during approval, CommandApprovalError if declined/cancelled, Error if the plugin is unavailable, or UNAVAILABLE if disabled.\nKeywords: connect plugin server, start plugin mcp, link plugin service. Examples: "Connect this plugin’s MCP server"; "Link the server configured in my plugin".', apply: (input) => {
      const { id, server } = input;
      const { config, managedStdio } = packages.get(input).mcpServers.find(({ name }) => name === server) ?? {};
      if (!config) throw new CommandRefusal('INPUT', 'This server configuration is unavailable in Do It For Me.');
      return mcp.connectPlugin({ pluginId: id, server, config, managedStdio });
    } }));
  registry.register(command({ output: jsonOutput, id: 'plugin.remove', approvalCopy: { title: 'Remove this plugin?', summary: 'Uninstalls this plugin.', actionVerb: 'Remove plugin' }, input: packageId, risk: 'destructive',
    approvalBinding: revisionBinding('1', 'plugin.remove', packageId, (input) => {
      const record = packages.find(input);
      return record ? JSON.stringify([record.root, record.digest, record.version, record.enabled]) : '';
    }),
    approval: (input) => ({ title: 'Remove plugin?', confirmLabel: 'Remove plugin',
      detail: `${packages.find(input)?.name ?? 'This plugin'}\n\nIts package files are deleted and cannot be restored. To use it again, install it again. Tasks, notes and local changes are kept.` }),
    description: 'Uninstall a non-bundled plugin and remove its package files and MCP registrations.\nUse when: The user asks to uninstall or remove a user-installed plugin package while keeping its tasks, notes, and local improvements.\nDon\'t use when: Disabling a bundled plugin — toggle it off instead; deleting a plugin’s local task data and saved answers — use plugin.trashData instead; removing a single file override — use plugin.removeImprovement instead.\nArguments: id (required pluginId from plugin.list or plugin.searchLocal).\nReturns: Undefined/null on success.\nSide effects: Disconnects and reconciles the plugin’s MCP servers, invalidates scoped controls, deletes the install record and package directory, and notifies listeners. Keeps tasks, notes, and local improvements. Requires owner confirmation in chat (destructive risk).\nFails when: Throws CommandRefusal with code INPUT on invalid id, CHANGED if the plugin changed during approval, CommandApprovalError if declined/cancelled, Error if the plugin is unavailable, bundled, or another package operation is in progress, BUSY while undoing, or UNAVAILABLE if disabled.\nKeywords: uninstall plugin, remove package, delete add-on. Examples: "Uninstall the custom plugin I added"; "Remove this third-party plugin package".',
    apply: async (input) => {
      try {
        await packages.remove(input, ({ id }) => {
          scoped?.invalidate(id);
          mcp.disconnectPlugin({ id });
          mcp.reconcilePlugin({ id, servers: [] });
        });
      } finally { changed(); }
    } }));
  registry.register(command({ output: jsonOutput, id: 'plugin.trashData', input: packageId, risk: 'local-reversible', approvalBinding: revisionBinding('1', 'plugin.trashData', packageId, revision),
    riskFor: (_, { actor }) => actor === 'agent' ? 'destructive' : 'local-reversible',
    approval: (input) => trashReview('plugin data', `Tasks and saved answers of ${packages.get(input).name}`),
    description: 'Move a plugin’s local task data and saved answers to Trash.\nUse when: The user explicitly asks to clear or delete a plugin’s stored task records and saved answers.\nDon\'t use when: Uninstalling the plugin package itself — use plugin.remove instead; clearing only plugin notes — use plugin.saveNotes with empty content instead; removing a prompt override — use plugin.removeImprovement instead.\nArguments: id (required pluginId from plugin.list or plugin.searchLocal).\nReturns: Undefined/null on success.\nSide effects: Moves the plugin’s local task data to Trash and notifies listeners. Does not uninstall the plugin or delete package files. Requires owner confirmation when called by the agent (destructive risk for agent, local-reversible for user).\nFails when: Throws CommandRefusal with code INPUT on invalid id, CHANGED if plugin revision changed during approval, CommandApprovalError if declined/cancelled, Error if the plugin is unavailable or another package operation is in progress, BUSY while undoing, or UNAVAILABLE if disabled.\nKeywords: clear plugin data, trash plugin tasks, wipe plugin answers. Examples: "Move this plugin’s saved task data to Trash"; "Clear the stored answers for this plugin".',
    apply: async (input, caller) => { await packages.trashData(input, caller); changed(); } }));
  registerNotesWrite({ registry, packages }, revision);
  registry.register(command({ output: jsonOutput, id: 'plugin.saveImprovement', input: pluginImprovement, risk: 'local-reversible',
    description: 'Save a local override replacing an installed plugin’s editable prompt file (or skill file for user callers).\nUse when: Saving a customized local override for an enabled plugin’s prompt file under prompts/.\nDon\'t use when: Editing a plugin’s skill file (SKILL.md or skills/*) as the agent — skill changes require owner review in Skills (use learned-skill tools instead); removing an existing override — use plugin.removeImprovement instead; updating freeform notes — use plugin.saveNotes instead.\nArguments: id (required pluginId), file (required relative path, 1–512 chars, to an editable prompt/skill file), content (required string, 1–16,000 chars), expectedUpstream (optional string up to 256 KB to guard against upstream drift).\nReturns: Undefined/null on success.\nSide effects: Writes a local overlay record into plugin_overrides without modifying the original installed package files.\nFails when: Throws CommandRefusal with code INPUT on invalid arguments, if called by the agent for a disabled/unavailable plugin, or if the agent targets a skill file; Error if the file is not editable, is a versioned skill managed in Skills, or the package/upstream changed; BUSY while undoing; or UNAVAILABLE if disabled.\nKeywords: override plugin prompt, customize plugin file, save local improvement. Examples: "Save my improved prompt for this plugin"; "Override the plugin’s system prompt locally".', apply: (input, { actor }) => {
      const agent = actor === 'agent';
      if (agent && !packages.enabled(input)) throw new CommandRefusal('INPUT', 'This plugin is unavailable or disabled.');
      if (agent && (packages.get(input).skills.some(({ file }) => file === input.file) || /(?:^skills\/|\/SKILL\.md$)/iu.test(input.file))) {
        throw new CommandRefusal('INPUT', 'Skill changes require owner review in Skills.');
      }
      return packages.saveImprovement({ ...input, agent });
    } }));
}

const removeChangeCopy = { title: 'Remove your change to this plugin file?', summary: 'Your version moves to Trash and the plugin’s own file is used again.', actionVerb: 'Remove change' };

function registerOverlayRemoval({ registry, packages }: Ports) {
  registry.register(command({ output: jsonOutput, id: 'plugin.removeImprovement', approvalCopy: removeChangeCopy, input: packageFile, risk: 'local-reversible', background: true,
    description: 'Move a local override for a plugin file to Trash, restoring the upstream file.\nUse when: Reverting a plugin prompt or file back to its original packaged version by moving the local improvement to Trash.\nDon\'t use when: Replacing the override with new text — use plugin.saveImprovement instead; uninstalling the whole plugin — use plugin.remove instead.\nArguments: id (required pluginId), file (required relative path, 1–512 chars, of the overridden file).\nReturns: Undefined/null on success.\nSide effects: Moves the pluginOverride snapshot to Trash so the plugin falls back to its upstream file. Requires owner confirmation when called by the agent (destructive risk for agent, local-reversible for user).\nFails when: Throws CommandRefusal with code INPUT on invalid arguments, CHANGED if the improvement changed during approval, CommandApprovalError if declined/cancelled, Error if the plugin or local improvement is unavailable or is a versioned skill managed in Skills, BUSY while undoing, or UNAVAILABLE if disabled.\nKeywords: revert plugin override, remove local improvement, reset plugin file. Examples: "Remove my local override for this plugin prompt"; "Revert this plugin file back to default".',
    riskFor: (_, { actor }) => actor === 'agent' ? 'destructive' : 'local-reversible',
    approvalBinding: revisionBinding('1', 'plugin.removeImprovement', packageFile, packages.improvementRevision),
    approval: (input) => namedReview(removeChangeCopy, { kind: 'Plugin', id: input.id, name: packages.get(input).name,
      rows: [{ label: 'File', value: input.file }] }), apply: packages.removeImprovement }));
}

// Connecting takes a token, so only the user does that.
function registerControlReads(registry: DesktopRegistry, scoped: ScopedControls) {
  const [get, , , inventory] = pluginControlRequest.options;
  registry.register(command({ output: jsonOutput, id: 'plugin.controlSettings.get', input: get, risk: 'read',
    description: 'Read the saved connection of a plugin with scoped controls (such as Home Assistant): its endpoint and connection id, never the token.\nUse when: the user asks whether the plugin is connected or which address it uses.\nDon\'t use when: connecting — the user enters the token in the plugin Settings tab; disconnecting — use plugin.controlSettings.disconnect.\nArguments: { type: "get", id: the plugin id from plugin.searchLocal }.\nReturns: { connectionId, endpoint }, or null when not connected.\nSide effects: none.\nFails when: the plugin has no control settings.\nKeywords: plugin connection, endpoint, connected. Examples: "Is Home Assistant connected?"; "What address does the plugin use?".',
    apply: (request) => scoped.settings(request) }));
  registry.register(command({ output: jsonOutput, id: 'plugin.controlSettings.inventory', input: inventory, risk: 'read',
    description: 'List one page of the devices and collections a connected plugin can control, and whether the user granted each one.\nUse when: the user asks which devices exist or which ones the AI is allowed to control.\nDon\'t use when: granting or revoking access — the user does that in the plugin Settings tab.\nArguments: { type: "inventory", id: plugin id, connectionId: from plugin.controlSettings.get, offset: 0 or the previous nextOffset }.\nReturns: { options: [{ kind, id, label, detail?, granted }], nextOffset }.\nSide effects: asks the plugin for its device list; changes nothing.\nFails when: the plugin is disabled, not connected, or the connection changed.\nKeywords: device inventory, granted devices, controllable devices. Examples: "Which devices can you control?"; "Is the kitchen light granted?".',
    apply: (request) => scoped.settings(request) }));
}

const disconnectCopy = { title: 'Disconnect this plugin?', summary: 'Removes its saved address and token. Connecting again needs the token.', actionVerb: 'Disconnect' };

function registerControlDisconnect({ registry, packages, changed }: Ports, scoped: ScopedControls) {
  const [, , disconnect] = pluginControlRequest.options;
  registry.register(command({ output: jsonOutput, id: 'plugin.controlSettings.disconnect', input: disconnect, approvalCopy: disconnectCopy,
    description: 'Disconnect a plugin with scoped controls (such as Home Assistant), deleting its saved address and token.\nUse when: the user asks to disconnect or sign the plugin out.\nDon\'t use when: turning the plugin off — use plugin.toggle; removing it — use plugin.remove.\nArguments: { type: "disconnect", id: the plugin id, connectionId: from plugin.controlSettings.get }.\nReturns: null on success.\nSide effects: deletes the saved connection and its token. Requires owner approval when called by the assistant.\nFails when: the plugin is not connected, the connection changed, or the approval is declined.\nKeywords: disconnect plugin, forget token, sign out. Examples: "Disconnect Home Assistant"; "Forget the Home Assistant token".',
    risk: 'local-reversible', riskFor: (_, { actor }) => actor === 'agent' ? 'destructive' : 'local-reversible',
    approvalBinding: revisionBinding('1', 'plugin.controlSettings.disconnect', disconnect, ({ connectionId }) => connectionId),
    // Nothing to disconnect means no card.
    approval: async ({ id }) => {
      if (!await scoped.settings({ type: 'get', id })) throw new CommandRefusal('HUMAN_REQUIRED', 'This plugin is not connected.');
      return namedReview(disconnectCopy, { kind: 'Plugin', id, name: packages.get({ id }).name });
    },
    apply: async (request) => { await scoped.settings(request); changed(); } }));
}

export function bindPackageCommands(ports: Ports & { setup: PluginSetup }) {
  const { registry } = ports;
  registerPackageReads(ports);
  registerPackageWrites(ports);
  registerOverlayRemoval(ports);
  const { scoped } = ports;
  if (scoped) {
    registerControlReads(registry, scoped);
    registerControlDisconnect(ports, scoped);
    for (const input of pluginControlRequest.options) {
      const type = input.shape.type.value;
      if (type === 'get' || type === 'disconnect' || type === 'inventory') continue;
      registry.register(command({ output: jsonOutput, id: 'plugin.controlSettings.' + type, input, uiOnly: true,
        description: 'Connect a scoped plugin with its endpoint and token, or manage its existing control grants.\nUse when: Called by the desktop UI to connect a plugin or update a control grant.\nDon\'t use when: Acting as the chat assistant — this command is UI-only; use integration.list or plugin.list instead.\nArguments: Discriminated pluginControlRequest object with type matching the command suffix and the fields required for that control action.\nReturns: PluginControlReply object for the requested control action.\nSide effects: Connects a scoped plugin credential or updates a control grant.\nFails when: Throws CommandRefusal with code HUMAN_REQUIRED if called by the agent, INPUT on invalid request fields, BUSY while undoing on writes, or UNAVAILABLE if disabled.\nKeywords: plugin connection settings, plugin token. Examples: "Connect a scoped plugin"; "Disconnect a scoped plugin connection".',
        risk: type === 'grant' ? 'local-reversible' : 'secret',
        apply: async (request) => {
          const result = await scoped.settings(request);
          if (type === 'connect') ports.changed();
          return result;
        } }));
    }
  }
}
