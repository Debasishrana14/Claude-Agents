---
name: design-architecture
description: Evaluate software design options, module boundaries, public interfaces, data migrations and lifecycle tradeoffs for consequential changes. Use when architecture decisions materially affect implementation, compatibility or reliability.
---

# Design Architecture

Establish observable requirements, nonfunctional constraints and invariants using repository evidence. Inspect existing consumers, patterns, integration points and current failure modes. Use `explore-code` when the implementation is unfamiliar.

Compare feasible approaches, including a small extension of existing code where appropriate. Evaluate coupling, ownership, data consistency, concurrency, failure and recovery behavior, compatibility, deployment and rollback. Assess cost and operational complexity in the actual environment. For public contracts or persistent data, trace existing readers and writers and describe safe transition order, version support and rollback conditions.

Select the simplest design satisfying the requirements. Define boundaries and interfaces, important inputs and outcomes, states and error behavior, dependencies and testable acceptance criteria. Identify independently assignable implementation steps and shared paths that require serialization. Record alternatives rejected with concrete reasons, unresolved decisions and the evidence needed to resolve them.

Return an implementable design and verification strategy; distinguish observed repository facts from proposed behavior. Use the coordinator's authorized scope for subsequent implementation.
