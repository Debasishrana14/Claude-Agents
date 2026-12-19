---
name: commit-message
description: Compatibility alias for write-commit. Use when the user explicitly invokes the former commit-message command.
disable-model-invocation: true
---

# Compatibility Alias

Continue the request using `write-commit` (plugin command `/engineering:write-commit`).
Load that skill through the Skill tool; if unavailable, read
`../write-commit/SKILL.md` relative to this skill directory. Preserve the user's scope,
format, and authorization. Do not run both workflows or create a second task.
