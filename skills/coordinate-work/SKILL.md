---
name: coordinate-work
description: Compatibility alias for coordinate-tasks. Use when the user explicitly invokes the former coordinate-work command.
disable-model-invocation: true
---

# Compatibility Alias

Continue the request using `coordinate-tasks` (plugin command `/engineering:coordinate-tasks`).
Load that skill through the Skill tool; if unavailable, read
`../coordinate-tasks/SKILL.md` relative to this skill directory. Preserve the user's scope,
format, and authorization. Do not run both workflows or create a second task.
