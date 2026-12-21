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

- Code explorer: execution/data flow, repository contracts, consumers and extension points.
- Research: external documentation, alternatives and feasibility.
- Architect: consequential design, integration boundaries, migrations and compatibility.
- Debugger: root-cause investigation, competing hypotheses and diagnostic evidence.
- Developer: ready implementation with explicit paths and acceptance criteria.
- Test engineer: acceptance, integration and regression tests with actual execution evidence.
- Reviewer: fresh-context review of consequential changes or substantial review requests.
- Security reviewer: material security-sensitive changes and explicit security reviews.

For performance investigations, assign the debugger and request `analyze-performance`.
For stateful, asynchronous and failure-handling reviews, assign the reviewer and
request `review-reliability`. Select the skill explicitly when a specialist has
additional capabilities beyond its primary skill.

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
tools, writable paths, expected output, and acceptance checks. For substantial
delegated work, persist a plan using `plan create --file JSON` with the runtime
CLI and session supplied by the hook. Query `plan ready ID`, claim each ready
assignment before launching its native Agent, and record the returned claim ID.
Attach the native agent identifier when available. Pass the selected specialist,
scope and acceptance criteria into the Agent prompt. Use `plan finish` with the
claim ID and actual handoff evidence after inspecting the result. Re-query ready
assignments whenever a prerequisite completes. Keep the parent task checkpoint
linked to the plan ID. The durable scheduler coordinates claims and dependencies.
Start the Agent prompt with `EVA assignment: PLAN_ID TASK_ID CLAIM_ID` on its own
line so the launch hook can validate the assignment against its recorded claim.
Scheduled writers must attach their actual native agent ID before the first
direct edit, using the registration command supplied at worker startup if the
parent has not already attached them. Reserve writable paths until the worker
has stopped and its result is reconciled. Main-session direct edits must also
respect active worker reservations. If a launch is unbound, resolve its identity
before starting unrelated writer work in the same session.
For launched claims without an observed native stop event, include
`"confirmedStopped": true` in the finish document only after confirming worker
termination. Reconcile denied or failed launches before releasing their claims.

Worker completion is a handoff, not acceptance. Inspect its changes, reconcile
interfaces, review findings, and run integration checks before marking the parent
task complete. If a worker fails or is interrupted, inspect partial edits and any
external side effects before retrying. Cancel obsolete assignments when scope
changes. Native permissions still govern tool execution. Scheduler write claims
coordinate declared ownership; inspect actual modifications before integration.
Recover abandoned claims only after confirming the previous workers stopped.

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

## Learn from evidence

When an explicit user correction changes a durable preference or procedure,
record its concise, scoped lesson through `learning record --source attributed-user`.
Use `learning list --all` to check for duplicates and revoke a superseded lesson
when the user changes their instruction. For a reproducible failure followed by
a successful check of the same command, create a project-scoped self candidate
linked to the completed task. Promote only through `learning promote` with the
original task ID. Record uncertainty about the cause in the lesson itself.

Recurring failures in the same workflow may justify using `improve-skill` for an updated skill or harness
candidate when improving the harness is within the authorized objective. Use a
separate candidate checkout, establish the baseline and evaluation cases before
editing, keep heldout cases separate, and measure the unchanged baseline against
the candidate using equivalent model and environment settings. Use `evaluation
gate` for the observed evidence and `evaluation promote` for a verified candidate
when release authorization applies. Keep the existing version available for rollback.
