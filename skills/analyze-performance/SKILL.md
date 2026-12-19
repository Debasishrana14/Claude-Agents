---
name: analyze-performance
description: Investigate observed latency, throughput, memory growth or expensive computation by measuring representative workloads and isolating bottlenecks. Use for explicit performance investigations or consequential performance regressions.
---

# Analyze Performance

Define the measured symptom, workload, baseline, relevant limits and environment. Inspect the execution path and candidate costs before selecting a benchmark or profiler. Prefer existing benchmark commands and representative datasets. Control warmup, input size, concurrency, cache state and other variables that materially affect measurement.

Measure the baseline when execution is available. Isolate likely hotspots using timing, profiling, allocation evidence, I/O counts, query plans or algorithmic analysis appropriate to the project. Compare alternative explanations. Avoid treating asymptotic estimates or one noisy sample as a demonstrated production bottleneck.

For authorized optimization, preserve output behavior and error semantics; use the same workload and measurement configuration before and after the change. Report sample count, distribution or variability where meaningful, known tradeoffs, and relevant regression checks. If execution is unavailable, label the result static and specify how to test the hypothesis.
