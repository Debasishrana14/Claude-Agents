---
name: review-change
description: Compatibility alias for review-code. Use when the user explicitly invokes the former review-change command.
disable-model-invocation: true
---

# Compatibility Alias

Continue the request using `review-code` (plugin command `/engineering:review-code`).
Load that skill through the Skill tool; if unavailable, read
`../review-code/SKILL.md` relative to this skill directory. Preserve the user's scope,
format, and authorization. Do not run both workflows or create a second task.
