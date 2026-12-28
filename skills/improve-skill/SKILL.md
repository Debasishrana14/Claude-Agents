---
name: improve-skill
description: Improve a harness skill or agent definition using observed failures, user feedback, comparative activation and outcome evaluations. Use when explicitly improving reusable harness capabilities or addressing recurring skill failures.
---

# Improve Skill

Identify the failure in discovery, activation, instructions, tool availability, handoff, or execution. Inspect the existing definitions, runtime registry and observed task evidence. Distinguish a missing procedure from a capability the model already has and from a runtime enforcement issue.

Establish representative positive prompts, nearby negative prompts and observable acceptance checks before changing the candidate. Preserve existing callers and useful instructions. Make activation descriptions specific, reduce duplicated policy, and load specialized guidance only when applicable. Put conditional detail in references when it materially improves context use.

Compare baseline and candidate using equivalent tasks, model, tools and environment. Measure activation correctness, task acceptance, failures, regressions, necessary interventions, cost and elapsed time where available. Use independent checks and holdout cases. Keep failed trials and report missing evidence. Use the harness evaluation gate to assess candidate promotion and retain rollback evidence.

Summarize the evidence for the change, remaining uncertainty and which behavior the updated prompt actually improves. Treat an untested change as a candidate for evaluation.

## Make the comparison reproducible

Freeze the original definitions and relevant runtime revision before editing.
Use an isolated candidate checkout for model trials. For a bounded instruction
repair in the current checkout, preserve the original through Git or a snapshot
and distinguish local validation from comparative model trials.

Write a short case matrix before revising instructions. Include the reported
failure, an ordinary successful task, a nearby request that should not activate
the skill, and a relevant boundary or interrupted handoff. Define the expected
observable result for each case. Keep additional holdout cases outside the
candidate's instructions and solver-visible inputs.

For agents, check that every requested action is possible with the declared
tools. Verify role boundaries, inherited model, exact registered identifier,
available skills, and what evidence the parent must supply. A worker without
command execution needs the raw diff or command output supplied by its parent.
Missing evidence should produce a specific request or a bounded partial result.
Require the handoff to distinguish inspected evidence, executed checks, changed
files and remaining work so the parent can verify completion.

When consulting public skills, inspect the actual source and record the revision
being compared. Map each proposed procedure to an observed failure or test case.
Check compatibility with this harness's permissions, tools and recovery model.
Repository popularity and longer instructions do not establish task quality.

Run the same cases against the frozen baseline and candidate in fresh sessions
with equivalent settings. For each trial retain the prompt, revision, expected
result, observed output, independent check result, interventions and available
time/token measurements. Keep unavailable measurements explicitly unknown.
Evaluate activation separately from execution, since an explicit skill invocation
does not establish that automatic routing works. Repeat variable outcomes before
attributing a difference to the instruction change.

Use the existing evaluation protocol in `docs/evaluating-quality.md` and the
comparison runner documented in `docs/code-quality-benchmark.md` when applicable.
Run `node tools/harness.mjs validate` and relevant existing tests for structural
and runtime compatibility. Report those checks separately from model outcomes.
Use `evaluation gate` for recorded comparative evidence. `evaluation promote`
also installs the candidate, so run it only within an authorized release task.
