---
name: explore-code
description: Trace a feature or subsystem through repository entry points, execution paths, data and state ownership, dependencies and tests. Use for unfamiliar implementations, impact analysis and integration discovery.
---

# Explore Code

Start from the observable feature, endpoint, command, event or failure. Establish the checkout and applicable project guidance. Locate entry points using routes, registrations, exports, event subscriptions or test fixtures. Search usages and definitions rather than relying on filenames alone.

Follow a representative successful path and the relevant failure path across layers. Track values, ownership, mutation, asynchronous boundaries, serialization and persistence. Resolve interfaces through their concrete implementations and note dynamic registration or external calls that cannot be established statically.

Find relevant maintained analogues and existing helpers. Examine consumers and tests to establish the contracts, invariants, extension points and realistic downstream impact. Scope further searches to unresolved questions.

For changes to shared symbols in a Git checkout, the runtime CLI `impact-context --symbol NAME` provides bounded literal reference candidates. Prefer compiler or language-server references where available, particularly for overloads, inheritance and dynamic registration. Inspect the returned files and existing tests before making compatibility claims.

Return an ordered flow with file/symbol references, data and state transitions, dependency map, reusable implementations, likely change boundaries and existing verification entry points. Label inferred or unverified links and provide a focused reproduction if needed.
