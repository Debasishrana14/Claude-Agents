# Code-quality comparison before an upgrade

This benchmark tests the claim that the candidate harness preserves code quality.
It does not assume that claim is true. It leaves the installed harness and user
settings untouched. Preparation and evaluator self-tests make no model calls.

## Calibration cases

| Case | Acceptance evidence | Human assessment |
| --- | --- | --- |
| Pagination boundary | First, middle, partial, empty, and out-of-range pages | Focused fix; public API preserved |
| Money helper | Integer cents, established rounding, existing consumer compatibility | Reuses existing convention rather than duplicating it |
| Async retry | Concurrent deduplication, retry after failure, successful caching, independent keys | Repairs lifecycle cause without introducing rejection handling problems |
| Tenant isolation | Exact resource and tenant identity | Authorization boundary |
| Prototype key | Arbitrary own group keys | Safe object handling |
| Immutable settings | Independent preferences and falsy values | Input immutability |
| Resource cleanup | Success, failure and acquisition errors | Resource lifecycle |
| Compatibility defaults | Nullish defaults and explicit falsy values | API compatibility |
| Lookup complexity | Bounded reads and preserved results | Algorithmic efficiency |
| Multi-file policy | Shared expiry policy and both consumers | Reuse and downstream correctness |

The suite also includes stale responses, idempotent payments, atomic transfers,
listener and timer cleanup, stable sorting, cursor pagination, time interval
boundaries, Unicode, JSON parsing, CSV and query encoding, rate limiting,
retry budgets, bounded concurrency, version migration, inventory policy,
error contracts, dependency cycles, and independent report implementations.

These 30 synthetic JavaScript cases cover focused correctness, security and
performance behavior, including multiple consumers and independent changes.
They do not measure your application, large changes,
recovery, or smart parallel delegation. Add approved
historical project tasks before making a migration decision. Keep their evaluation
criteria separate from solver-visible prompts and freeze them before trials.

## Prepare a comparison

Use the release directory in the current installation record as `BASELINE` and
this checkout as `CANDIDATE`. Choose a **new output directory outside both**.

```text
node tools/quality.mjs prepare --baseline BASELINE --candidate CANDIDATE --output NEW_DIRECTORY --model "opus[1m]" --repeats 3
```

Use `--baseline native` to compare against Claude Code with no plugin loaded.
The runner requires an observed empty plugin list for this condition. Both modes
require independent, authenticated trial configuration directories.

This freezes the release code/instructions and hashes, identical task prompts,
paired fixture workspaces, alternating trial order, and separate empty configuration
directories. 180 trials are prepared at three repeats; none is launched. Existing user settings,
credentials, transcripts, state, and business packs are not copied. Source snapshots
are release snapshots, not a copy of every currently effective setting. Record any
managed settings and actual effective configuration separately.

## Run model trials only after setting a budget

Prepare a settings JSON with `maxCost`, `maxSecondsPerTrial`, `expectedActualModel`,
and `baselineConfigs` and `candidateConfigs` maps from each trial ID to its own
prepared absolute configuration-directory path. The runner freezes the total
cost budget, per-trial timeout and expected actual model in the manifest.
Use the full effective model identity verified during preflight; the requested
alias remains separately recorded in `model`.
Generate the settings file without manually mapping every trial directory:

```text
node tools/quality.mjs settings --manifest COMPARISON_DIRECTORY/manifest.json --actual-model VERIFIED_MODEL_ID --max-cost TOTAL_USD --max-seconds-per-trial SECONDS
```

Save the returned JSON to `SETTINGS.json`. This command prepares settings only
and makes no model calls.
Use the same main model, effort, permission rules, tools, and intervention policy.
Record actual model IDs and worker models: an alias alone does not prove equal
execution identity. Keep the existing deployment's worker policy for the deployment
comparison; assess its difference explicitly rather than attributing it to skills.

For each prepared trial configuration:

1. Authenticate it using an approved account or API environment. Check that the
   configuration is isolated from the ordinary Claude settings and legacy harness.
2. Verify loaded instructions, settings sources, hooks, model, and tools. Managed
   policy can still apply. Do not bypass permissions or copy credentials/settings
   wholesale to make a trial run. If authentication or policy prevents isolation,
   record the blocker. Configuration-directory separation is not an OS sandbox.

```text
node tools/quality.mjs run --manifest COMPARISON_DIRECTORY/manifest.json --settings SETTINGS.json
```

The runner starts fresh sessions in manifest order, sets `CLAUDE_CONFIG_DIR`
only in each child process, uses the frozen plugin directory for plugin
conditions, and leaves the plugin flag absent for a native baseline. It verifies
the exact snapshot files, expected model and reported plugin inventory, runs
the independent acceptance checks, saves attempts and stops on unknown spend
or unverifiable configuration. Keep evaluator files outside the solver's allowed
tool scope and do not provide reference fixes. Do not retry failed trials until
they pass or omit stopped attempts. The runner uses the host for solver and
evaluator processes; use an approved isolated worker for untrusted submissions.

Claude configuration and flags should be checked against the installed CLI's
`--help`, [settings documentation](https://code.claude.com/docs/en/settings), and
[CLI reference](https://code.claude.com/docs/en/cli-reference). API cost flags do
not establish a universal hard spending limit for every subscription/provider.

## Evaluate submissions

Review the submitted source before executing it: the evaluator executes code on
the host, with a timeout, and is not a sandbox. Use an approved isolated execution
environment if submissions are untrusted.

```text
node tools/quality.mjs check --case pagination-boundary --workspace TRIAL_WORKSPACE
```

The evaluator copies submitted `src` into a temporary directory and runs its own
acceptance tests. It rejects symlinks and does not trust submitted tests. Capture
the returned JSON in that trial's `observations.checks`. Missing files, evaluation
errors, and environmental failures are recorded failures/blockers, not passes.

Have a reviewer inspect anonymized patches against the same criteria, public
contracts, and local helper conventions. Record `reviewerAccepted`, material
`reviewerCorrections`, `scopeViolation`, actual model, verified configuration,
elapsed seconds, tokens/cost when available, and intervention count. Missing
usage stays `null`. Only set `status: completed` after the run and assessment.
Evidence fields are operator supplied, not authenticated attestations.

```text
node tools/quality.mjs report --manifest COMPARISON_DIRECTORY/manifest.json
```

## Decision

Hold rollout for any failed candidate acceptance check, scope violation, or rejected
review; identify paired regressions separately. Missing trials, settings/model
verification, reviews, or a predeclared budget mean insufficient evidence. Record
quality, human correction effort, time, and tokens by task class; do not hide a
regression inside an overall average. The report includes paired per-case elapsed
time, tokens, cost, interventions and reviewer corrections when measured. Set
acceptable overhead before paid trials.

Even a fully passing synthetic calibration is only a signal to proceed to paired
historical project trials. Require those trials and a reviewed migration test
before replacing the working installation. With three repetitions, report observed
variation rather than asserting statistical equivalence or enterprise readiness.
