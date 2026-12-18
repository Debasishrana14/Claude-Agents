---
name: diagnose-issue
description: Investigate failures and establish root causes when diagnosis is requested without implementation. For diagnose-and-fix requests, use development with an investigation phase.
---

# Diagnose Issue

Restate the symptom and define what evidence would establish a root cause. Use
the narrowest effective combination of reproduction, tracing, comparison,
hypothesis elimination, history, boundary analysis, lifecycle analysis, or
temporary instrumentation.

For uncertain or substantial failures, proactively assign a debugger to an evidence-backed hypothesis and research to independent dependency or call-site questions. Run ready investigations concurrently under the active delegation profile. Keep simple, understood failures direct.

Stop at an evidence-backed root cause. Report affected scope, rejected
hypotheses, fix constraints, confidence, and unknowns. Do not implement unless
the user also asks for a fix.
