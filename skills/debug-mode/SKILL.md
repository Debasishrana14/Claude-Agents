---
name: debug-mode
description: Compatibility alias for diagnose-issue. Use when the user explicitly invokes the former debug-mode command.
disable-model-invocation: true
---

# Compatibility Alias

Continue the request using `diagnose-issue` (plugin command `/engineering:diagnose-issue`).
Load that skill through the Skill tool; if unavailable, read
`../diagnose-issue/SKILL.md` relative to this skill directory. Preserve the user's scope,
format, and authorization. Do not run both workflows or create a second task.
