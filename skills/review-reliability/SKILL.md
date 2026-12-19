---
name: review-reliability
description: Inspect error handling, silent failures, partial writes, retries, idempotency, cancellation, resource cleanup and concurrency. Use for consequential stateful, asynchronous, integration or failure-handling changes.
---

# Review Reliability

Trace each material operation through success, failure before mutation, partial mutation, retry, cancellation, restart and concurrent execution where applicable. Identify who owns persistent state, what is atomic, and where external effects occur. Check whether failures can be reported as success or swallowed without an actionable signal.

Examine catch/finally blocks, return values, timeouts, retry conditions and boundedness, transaction boundaries, duplicate requests, stale versions, resource cleanup, and the ordering of writes and acknowledgments. Consider actual framework behavior and existing recovery paths. Trace legitimate consumers before recommending a stricter contract.

For each issue identify a concrete sequence that reaches inconsistent state, an inaccurate result, a leak, or repeated side effect. Describe the expected invariant, actual outcome, relevant file/symbol evidence, and a focused check that would detect it. Use severity based on impact and reachability; label timing or environment assumptions explicitly.

Return actionable findings and residual risks. Hand repairs and validation to the coordinator unless the review request includes implementation.
