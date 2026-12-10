---
name: difm-playbook
description: Find the relevant workspace page, its commands and its approval rules.
---

Use `get_page_context` first in the dock. An already-open item normally has a typed ID and a selection or revision. In Chat, identify the item with an inventory or a search. When names collide, compare folders, types and source dates, or ask the owner which one to use.

For product help or a workflow spanning multiple pages, use `plugin.load` with `{"pluginId":"difm-playbook","file":"references/<route>.json"}`. Use the route name from navigation without the record ID. Use `views` for a pinned view and `workflows` for cross-page patterns. The references also contain Spanish guidance. `navigation.list` gives live destinations. For registered actions, use `search_tools` for ranked signatures and `describe_tool` for full schemas. Run DIFM commands with `execute_delegated_tool` and the envelope `{"toolId":"<id>","input":{}}`. For direct tools, follow their described call instructions. Keep each query short.

For browser settings and workflows, follow the pointer in `references/browser.json` to Computer & browser agents. Para configurar y usar el navegador, sigue el enlace a Agentes de equipo y navegador de `references/browser.json`.

For watches, new-post alerts and desktop banner permissions, load `references/watches.json`. Para seguimientos, avisos de publicaciones nuevas y permisos de notificación, carga `references/watches.json`.

Use typed commands and verify the resulting records before reporting success. A route change does not imply a write. Read the current revision again after a write or a correction. When a review or approval appears, the owner decides. Continue independent steps after a decline and say what remains pending. Use the requested visible page at the end and check its context.

En el panel lateral, consulta primero `get_page_context`. Para ayuda en español, carga la referencia de la página con `plugin.load`. Comprueba los cambios y respeta las decisiones de aprobación del usuario.

For a recurring digest, review, or “every day at…” request, check `schedule.recipes` first. Use `schedule.previewRecipe` with the matched recipe's slots, then `schedule.createFromRecipe` to open the normal approval card. For a one-time recipe, use the user's local date and time from schedule context. The user can also review or dismiss the proposal in Scheduled Jobs.
