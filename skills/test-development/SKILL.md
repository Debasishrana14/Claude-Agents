---
name: test-development
description: Design, implement and execute focused automated tests for new observable behavior, reproducible bugs, component integration and credible downstream regressions. Use when tests must be written or repaired and verified.
---

# Test Development

Read the behavior contract, existing test conventions, test runners and relevant public interfaces. Map each important requirement and credible failure mode to an observable outcome. Select the narrowest useful test level; prefer real collaborators where inexpensive and deterministic, and replace external side effects with controlled fixtures.

For a behavioral repair, reproduce the failure before changing production code when practical. Confirm that the test fails for the intended symptom, rather than a fixture or setup error. For a new feature, establish behavior tests against the intended contract and coordinate their order with implementation. Do not weaken existing assertions to make a failure disappear.

Cover meaningful boundaries, invalid input, repeated or interrupted operations, concurrent behavior and existing consumers when those apply. Keep expected results independent of the implementation algorithm and use project-appropriate data and tolerances. Control clocks, randomness, process state and external services where relevant. Test failure paths and cleanup as well as successful return values.

For risky changes to legacy behavior, capture representative existing outcomes before editing. Use reviewed fixtures, numerical tolerances, persisted file or database formats and relevant downstream behavior. Separate the intended correction from cases that must continue working. Where the project declares protected verification inputs, import them with `task define --from-project` before implementation. A local receipt does not substitute for independent CI checks of critical behavior.

Run the focused tests with native permissions and inspect the actual exit status and failure output. Escalate to integration or broader checks when the changed contract warrants it. A test that passes both broken and repaired behavior needs a stronger assertion. Record any unavailable dependency or verification limitation.

Return test files and criteria covered, reproduction evidence, commands and outcomes, and gaps. For manual acceptance or ticket-ready cases, use `verify-change` instead.
