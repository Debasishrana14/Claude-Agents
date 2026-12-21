# Changelog

## Unreleased

- Enforce active scheduled direct-write reservations across workers and the main
  session, require native agent attachment before scheduled writer edits, and
  reject nested delegation when subagent metadata is available.
- Bound and relevance-rank local skill metadata and inferred lessons; reduce
  routing context for ordinary conversation.
- Expand independent synthetic acceptance cases from three to thirty, add a native
  Claude Code baseline, and report observed paired overhead by task.
- Recover abandoned state locks only when the recorded owner process is confirmed
  dead and the original lock identity is preserved. Add a case-weighted acceptance
  threshold and optional small-task token overhead limits to the release gate.

- Introduce code exploration, architecture and security specialists; consolidate
  test writers into an executable test engineer. Add focused procedures for
  reliability, performance and evidence-based skill improvement. Keep historical
  skill commands explicit-only and load supporting guidance on demand.

- Persist capability-selected specialist plans with dependency-aware scheduling,
  atomic claims, write ownership, bounded retries, and interrupted-worker recovery.
- Capture scoped user corrections and verified recovery lessons; expose approved
  memory during main-session and specialist execution.
- Record integrity-checked evaluation trials, compare paired outcomes with
  confidence intervals, and gate promotion of the exact candidate revision.

- Add an isolated paired code-quality calibration with frozen release snapshots,
  task prompts, evaluator-owned acceptance tests, and an evidence completeness
  gate. No model-driven quality result is implied by evaluator self-tests.

- Introduce canonical action-based workflow names with compatibility aliases;
  add planning and interrupted-task recovery, and consolidate change verification.
- Separate file access, delegation approval, and completion policy handlers.
  Support explicit operator-configured memory and temporary write directories.
- Record bounded recovery references before compaction and at session end,
  preserving verification revisions and applying session-receipt retention.
- Keep agent definitions and instruction-level model ceilings unchanged for the
  later agent refactor.

- Bind every required validation check to explicit argv; reject unbound legacy
  contracts until redefined. Keep failures open across checkpoints until the
  same check succeeds on current inputs.
- Fingerprint declared ignored project inputs and record evidence limitations.
- Replace full plugin startup policy injection with a bounded core and load
  workflow details on demand. Clarify automatic delegation and causal diagnosis.

- Consult project naming evidence for identifier changes and reject incomplete
  sentence-style names during development and review.

- Clarify outcome-based use without requiring users to select components.
- Tighten development context gathering and reuse of plans already in chat.
- Add a paired evaluation protocol for quality, reviewer effort, and overhead.

## 2.0.0 — beta preparation

- Package generic engineering workflows as a native Claude Code plugin.
- Support local installation and per-clone enable/disable settings.
- Discover optional business knowledge in the application; keep it local by default.
- Keep business role descriptions separate from native tool permissions.
- Retain legacy installation rollback and migration removal with drift checks.
- Preserve existing local task records and legacy project-contract compatibility.
- Prepare a public export from an explicit file list without company knowledge,
  developer state, or existing Git history.
- Reject linked release assets that could escape the source directory.

This is beta preparation, not a published release or a guarantee of code quality.
See [release gates](docs/releasing.md) and [validation](docs/validation-2.0.0.md).
