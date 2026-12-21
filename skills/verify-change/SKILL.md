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

For desktop or native applications, inspect `project-context` and the affected build configuration. Use existing project-approved launch and automation commands when available. Verify relevant user flows, save/reopen behavior, resource cleanup, compatibility and error recovery using disposable test data. Capture actual observations or test artifacts; a successful build alone does not establish UI behavior. Use a controlled Windows test environment when the application requires native Windows.

For manual cases or ticket-ready QA drafting, read [references/manual-qa.md](references/manual-qa.md) in this skill directory and follow its procedure. Manual test execution and drafting are distinct activities; identify the observed result or mark cases as Not run.
