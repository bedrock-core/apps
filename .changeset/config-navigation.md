---
"@bedrock-core/config": minor
---

Open Config directly from its command or `config.open(player)`. Back returns to the caller when present and closes the screen at the root. `registerConfig` accepts `commands` as its command registration option.

Use `config()` from `@bedrock-core/config/builder` before `ui()` to generate screens from a behavior script’s `registerConfig()` call. Switch between registered addons from the scope picker. The sidebar highlights the active addon. Config remembers each player’s window size across addons. Each menu opens as a separate screen. Back returns to the parent section or roster, and the editor header identifies the selected player.
