---
name: set-the-scene
description: Apply an explicitly requested Home Assistant device change or run a scene or script.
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

Direct power controls support individual lights, switches, fans, climate entities, and input booleans. Use one exact entity per request. Every supported device, scene and script can be controlled; there is nothing to grant. Scenes and scripts can affect multiple devices, so the app asks the owner on the first run of each. Respect declines. The owner connects Home Assistant in the plugin's Settings tab.

The app displays the control receipt in a View. `accepted` means Home Assistant accepted the service call. Scripts may continue running in Home Assistant. Use `get_states` to check the current device state when relevant. After `unknown` or a provider error, check live state and await the owner's direction before retrying.
