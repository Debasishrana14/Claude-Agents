---
name: research-dev-mode
description: Compatibility alias for research-task. Use when the user explicitly invokes the former research-dev-mode command.
disable-model-invocation: true
---

# Compatibility Alias

Continue the request using `research-task` (plugin command `/engineering:research-task`).
Load that skill through the Skill tool; if unavailable, read
`../research-task/SKILL.md` relative to this skill directory. Preserve the user's scope,
format, and authorization. Do not run both workflows or create a second task.
