# Plugins

Bundled extensions to DIFM. `agent/` equips the assistant and `regular/` extends the app. A plugin can use both systems under a shared identity. Keep vendor integration code in its owning plugin or adapter. No plugin can set host permissions or own app-wide data.

See the [extension guide](../docs/extension-guide.md) for a small Agent Plugin and its import test.
