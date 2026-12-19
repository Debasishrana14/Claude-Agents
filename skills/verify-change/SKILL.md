---
name: verify-change
description: Verify a change against acceptance criteria using appropriate automated checks and manual cases, or draft ticket-ready QA when requested. Distinguish planned tests from observed execution.
---

# Verify Change

## Select the verification scope

For a verification request, inspect the change, its consumers, acceptance criteria,
and existing test commands. Select checks that can expose the relevant failure;
run authorized local checks and report actual results. Use `task check` for a
contracted runtime task so results bind to its revision and source fingerprint.
Do not expand into production fixes unless authorized. Return supported findings
and blockers when the request is verification only.

Report current acceptance evidence, actual checks and remaining gaps. If automated tests need to be authored, use the test-development skill for that work.

For manual cases or ticket-ready QA drafting, read [references/manual-qa.md](references/manual-qa.md) in this skill directory and follow its procedure. Manual test execution and drafting are distinct activities; identify the observed result or mark cases as Not run.
