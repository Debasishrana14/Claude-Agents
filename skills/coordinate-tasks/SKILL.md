---
name: coordinate-tasks
description: Orchestrate substantial investigation, implementation, testing and review with skill-aware specialists, parallel independent work and durable handoffs. Use proactively when specialist expertise or multiple independent deliverables add value.
---

# Coordinate Tasks

The main session is the orchestrator and owns the end-to-end outcome. It may
launch any appropriate native specialist within the active delegation profile.
Workers execute bounded assignments; communicate through their results.

## Select and dispatch specialists

Interpret the complete conversation and project evidence. Identify deliverables,
required capabilities, dependency order, shared interfaces and write ownership.
Choose the appropriate specialist for each useful independent assignment:

- Research: project discovery, external documentation, alternatives and feasibility.
- Debugger: root-cause investigation, competing hypotheses and diagnostic evidence.
- Developer: ready implementation with explicit paths and acceptance criteria.
- Feature-test-writer: new behavior and acceptance tests.
- Impact-test-writer: credible downstream regression paths after contract analysis.
- Reviewer: fresh-context review of consequential changes or substantial review requests.

Use the native Agent tool with the exact registered specialist identifier (the
`engineering:` prefix applies in plugin mode). Select additional installed
project or user specialists when their domain knowledge fits better. Include
relevant engineering and project skills in the assignment; workers can invoke
skills within their scope. Launch independent ready assignments concurrently;
wait for prerequisite evidence before assigning dependent work. If the native
agent tool is unavailable, carry out the authorized task directly and report it.

At initial triage, after discovery, after implementation and before completion,
reassess whether specialist expertise, parallelism or independent review is
valuable. For substantial changes dispatch an independent reviewer unless the
profile, user constraint or tool availability prevents it. Record material
reasons for skipping useful delegation in the existing task checkpoint or final
assessment. Do not launch duplicate investigations merely to increase agent count.


Treat each assignment as a contract: objective, inputs, dependencies, allowed
tools, writable paths, expected output, and acceptance checks. Launch only ready
tasks whose dependencies are satisfied. Keep writer ownership disjoint, and
serialize edits to shared contracts. Retain task identifiers and states in the
existing runtime checkpoint rather than creating a second task database.

Worker completion is a handoff, not acceptance. Inspect its changes, reconcile
interfaces, review findings, and run integration checks before marking the parent
task complete. If a worker fails or is interrupted, inspect partial edits and any
external side effects before retrying. Cancel obsolete assignments when scope
changes. The current runtime does not enforce scheduling or path ownership;
these remain coordinator responsibilities.

Choose coordination when independent investigations, separable implementation,
or durable staged handoffs justify it. A multi-file change alone is insufficient.
Reconsider after initial investigation and when complexity changes; users should
not need to request delegation. Stop parallel work when findings converge or
integration costs outweigh further independent evidence. Competing fixes are
experimental and off by default; a disposable worktree is not a sandbox.

Before each worker, define its bounded task, model, access, expected result, and
reason delegation is useful. Automatic mode permits bounded reader/writer
assignments without per-agent approval. Respect explicitly selected restrictive
profiles and the shared inherited-model policy. Prefer direct work when worker
startup, repeated reads, and integration outweigh useful independent work.
Pass only a concise baton to the next stage:

```text
Stage and result:
Changed files:
Contracts/decisions:
Approved scope and user overrides:
Evidence/type check:
Input required by next stage:
Unknowns and risks:
```

Use the runtime CLI to begin one task for the objective. Save the baton with
`task checkpoint` after each stage and before interruption. Inspect unfinished
records on restart and resume only the objective the user still wants. Run
relevant executable checks before `task complete`; record skipped validation
explicitly. Do not create extra artifacts when the task record is sufficient.
After two equivalent failures, change approach or report the blocker.
