---
name: set-the-scene
description: Apply an explicitly requested Home Assistant device change or run a granted scene or script.
---

Resolve the named target with `invoke_plugin_tool`, `id` `home-assistant`, and `list_entities` or `get_states`. If the target is ambiguous, ask the owner to choose. For named automations, filter by `domain` `scene` or `script`. Use `control_plugin_tool` with `id` `home-assistant`, the appropriate `tool`, and `arguments` from the table.

| Tool | Required arguments |
| --- | --- |
| `turn_on` | `entity_id` |
| `turn_off` | `entity_id` |
| `set_brightness` | Light `entity_id`, integer `brightness_pct` from 0 to 100 |
| `set_temperature` | Climate `entity_id`, numeric `temperature`, `unit` (`C` or `F` as configured in Home Assistant) |
| `run_scene` | Scene `entity_id` |
| `run_script` | Script `entity_id` |

Direct power controls support individual lights, switches, fans, climate entities, and input booleans. Use one exact entity per request. A device or room grant is checked on each request. Scenes and scripts require grants for the named scene or script and can affect multiple devices. The app asks for first-use approval before sending the control. If a grant is missing, direct the owner to the Home Assistant plugin's Settings tab. Respect declines and leave settings to the owner.

The app displays the control receipt in a View. `accepted` means Home Assistant accepted the service call. Scripts may continue running in Home Assistant. Use `get_states` to check the current device state when relevant. After `unknown` or a provider error, check live state and await the owner's direction before retrying.
