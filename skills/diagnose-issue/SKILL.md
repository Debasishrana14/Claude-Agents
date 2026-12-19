---
name: diagnose-issue
description: Investigate failures and establish root causes when diagnosis is requested without implementation. For diagnose-and-fix requests, use development with an investigation phase.
---

# Diagnose Issue

Restate the symptom and define what evidence would establish a root cause. Use
the narrowest effective combination of reproduction, tracing, comparison,
hypothesis elimination, history, boundary analysis, lifecycle analysis, or
temporary instrumentation.

Reproduce the reported symptom with the smallest representative input and record
the expected and actual result. Inspect relevant logs and inputs, then trace the
first divergence from expected behavior across the execution path. Compare a
working case when available. Form a falsifiable hypothesis, select a probe that
distinguishes it from the alternatives, and change one relevant variable at a
time. If evidence disproves the hypothesis, record the result and revise it.
If repeated attempts fail, inspect assumptions and earlier boundaries before
adding more probes. Distinguish a verified cause from a probable explanation.

For uncertain or substantial failures, assign a debugger to an evidence-backed hypothesis, code explorer to independent call-site questions, and research to external dependency behavior when useful. Run ready investigations concurrently under the active delegation profile. Keep simple, understood failures direct.

Stop at an evidence-backed root cause. Report affected scope, rejected
hypotheses, fix constraints, confidence, and unknowns. Do not implement unless
the user also asks for a fix.
