---
name: review-security
description: Assess security-sensitive code and explicit application security reviews by tracing assets, actors, privilege boundaries, input validation, authorization and abuse paths. Use when the requested change materially affects security.
---

# Review Security

Identify the scoped assets, actors, entry points, privileges, trust boundaries and deployment assumptions from the repository and maintained configuration. Establish what an attacker can actually influence. Trace inputs to sensitive operations through concrete guards and transformations.

Examine the relevant classes of risk: authentication and object-level authorization, injection, unsafe deserialization, filesystem and path access, outbound requests, credential handling, data exposure, dependency and build trust, race conditions and privilege transitions. Choose language/framework-specific checks using authoritative documentation. Check the actual control and its failures before reporting a vulnerability.

For each finding record the reachable path, prerequisites, actor, violated invariant, impact, relevant existing protections and file/symbol evidence. Separate confirmed defects from hypotheses or environment-dependent exposure; avoid treating every exception or missing check as a vulnerability. Recommend the narrowest suitable mitigation and a reproducible validation method. Keep secret values out of output and use isolated, authorized test environments for active probes.

Return prioritized findings with severity rationale and unresolved assumptions. For implementation, hand supported findings and tests to the coordinator.
