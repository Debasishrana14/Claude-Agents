---
name: improve-skill
description: Improve a harness skill or agent definition using observed failures, user feedback, comparative activation and outcome evaluations. Use when explicitly improving reusable harness capabilities or addressing recurring skill failures.
---

# Improve Skill

Identify the failure in discovery, activation, instructions, tool availability, handoff, or execution. Inspect the existing definitions, runtime registry and observed task evidence. Distinguish a missing procedure from a capability the model already has and from a runtime enforcement issue.

Establish representative positive prompts, nearby negative prompts and observable acceptance checks before changing the candidate. Preserve existing callers and useful instructions. Make activation descriptions specific, reduce duplicated policy, and load specialized guidance only when applicable. Put conditional detail in references when it materially improves context use.

Compare baseline and candidate using equivalent tasks, model, tools and environment. Measure activation correctness, task acceptance, failures, regressions, necessary interventions, cost and elapsed time where available. Use independent checks and holdout cases. Keep failed trials and report missing evidence. Use the harness evaluation gate to assess candidate promotion and retain rollback evidence.

Summarize the evidence for the change, remaining uncertainty and which behavior the updated prompt actually improves. Treat an untested change as a candidate for evaluation.
