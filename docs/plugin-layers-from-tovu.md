# Plugin layers: what Tovu/Jini already do

2026-11-30 · From the Tovu session (tovu-ad), researched over Jini and Tovu main. Verify line numbers before relying on them. Jini paths are under `Jini/packages/agent-plugins` unless noted.

The owner's model is four layers per plugin: the upstream package, local improvements, notes, and data.

## 1. Upstream package
- Each plugin is a content-addressed, read-only (0o555) tree at `ws/<ws>/<pluginId>/package/sha256/<digest>/` (`core/persistent-state.js:9-12`, `src/lifecycle/layout.ts`).
- Bundled plugins re-seed every boot (`lifecycle/seed-bundled.ts`). Shipped digests are recorded in `bundled-digests.ts`. Seeding never deletes old copies.
- User installs go through `lifecycle/update.ts`.
- **Never edit installed package files in place.** Jini treats edited files as tampered and moves them aside (`install.ts:377-395`).

## 2. Local improvements
- Overlays do **not** patch the plugin. `content/agent-plugin-overlays/<id>/GUIDANCE.md` is host text placed **before** the plugin's own guidance.
- An overlay can also add `host/<name>.md` files.
- It can add to or override the guidance for one skill with a "## Host details for skills/X/SKILL.md" section. It can't change skill files.
- They're applied by `src/site/host-plugin-guidance.ts` (`deliverHostPluginGuidance` ~185, `readHostPluginRefOverlays` ~232, 256 KiB/file cap).
- Tovu points it at the overlay folder in `apps/website/src/features/agent-plugins/host-overlays-dir.ts` (env `TOVU_AGENT_PLUGIN_OVERLAYS_DIR`).
- Overlays ship with the product, so they survive updates. But there is **no per-user overlay**.
- There's a separate "customize" path (`src/site/customize-tool.ts` + `folder-zip-node.ts:177`). It does an exact-once string replace and installs a **new** plugin identity `local/<name>`, so it never picks up later upstream changes.
- Upgrades vs local edits: `update.ts:438` keeps one live copy and moves the old one to a rollback area. An edited copy is set aside or **blocks** the upgrade (`site/bundled-id-upgrade.ts:132-134`). Edits are **never merged**.

## 3. Notes
- Plugin memory exists: `<pluginId>/memory/notes` (16 KiB cap) and `memory/learned` (1 MiB).
- Tools: `lifecycle/host-tools/write-note-tool.ts` (`agent_plugin_write_note`, for notes the user asked for) and `memory-tools.ts`.

## 4. Data
- `<pluginId>/data/` is kept on upgrade (`update.ts:447`).
- It's also kept on uninstall unless the user deletes memory: there's a confirmation preview, then the whole plugin folder is deleted (`uninstall.ts:227-277`).
- DB tables `p_{pluginId}__*` (`Jini/packages/db/src/data-modules/data-module.ts`):
  - schema changes only ever add; dropped columns stay;
  - the DB is snapshotted before each change;
  - there's **no purge path**, so tables stay forever;
  - plugin IDs are retired permanently.
- Agent plugins don't use data modules today.

## Advice for DIFM
1. Reuse the layout as-is: the read-only digest `package/` plus `data/` plus `memory/{notes,learned}`. Data and memory already survive updates and need confirmation to delete.
2. Reuse the overlay formatter (`host-plugin-guidance.ts`, which takes the overlay folder as an injected dependency), but point it at a **per-user, per-plugin** folder.
3. **Missing piece: a real merge.** Store each local edit together with the upstream digest it was based on. After an update, re-apply it exact-once (like `folder-zip-node.ts`). If the text it anchors to is gone, mark it CONFLICT and keep it. Never drop it.
4. **Missing piece: purge for `p_*` tables.** If we use them, add a confirmed uninstall-and-purge. A purged plugin ID can't be reused.
