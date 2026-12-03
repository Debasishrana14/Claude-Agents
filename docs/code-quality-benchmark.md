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

These are small synthetic JavaScript cases. They do not measure your application,
large changes, security, recovery, or smart parallel delegation. Add approved
historical project tasks before making a migration decision. Keep their evaluation
criteria separate from solver-visible prompts and freeze them before trials.

## Prepare a comparison

Use the release directory in the current installation record as `BASELINE` and
this checkout as `CANDIDATE`. Choose a **new output directory outside both**.

```text
node tools/quality.mjs prepare --baseline BASELINE --candidate CANDIDATE --output NEW_DIRECTORY --model "opus[1m]" --repeats 3
```

This freezes the release code/instructions and hashes, identical task prompts,
paired fixture workspaces, alternating trial order, and separate empty configuration
directories. Eighteen trials are prepared; none is launched. Existing user settings,
credentials, transcripts, state, and business packs are not copied. Source snapshots
are release snapshots, not a copy of every currently effective setting. Record any
managed settings and actual effective configuration separately.

## Run model trials only after setting a budget

Set `budget.maxCost` and `budget.maxSecondsPerTrial` in the manifest before launching.
Set `expectedActualModel` to the full effective model identity verified during
preflight; the requested alias remains separately recorded in `model`.
Use the same main model, effort, permission rules, tools, and intervention policy.
Record actual model IDs and worker models: an alias alone does not prove equal
execution identity. Keep the existing deployment's worker policy for the deployment
comparison; assess its difference explicitly rather than attributing it to skills.

For each trial in manifest order:

1. Set `CLAUDE_CONFIG_DIR` **only in the child process environment** to that trial's
   configuration directory. Install the corresponding frozen harness there using
   its own CLI and `--home`. Never run installation without the explicit isolated
   home. If a historical release cannot be recreated, record the trial as blocked;
   do not silently substitute the current installer or disable its hooks.
2. Launch a fresh Claude session in that trial's workspace, with the same explicit
   model and effort. For this first comparison use the legacy installation path
   for both conditions, so plugin migration is not a second changing variable.
   Test the native-plugin deployment separately after calibration.
3. Verify loaded instructions, settings sources, hooks, model, and tools. Managed
   policy can still apply. Do not bypass permissions or copy credentials/settings
   wholesale to make a trial run. If authentication or policy prevents isolation,
   record the blocker. Configuration-directory separation is not an OS sandbox.
4. Give only `prompt.txt` and the fixture workspace to the solver. Do not provide
   evaluator code, reference fixes, or this repository as task context. Keep
   evaluator files outside the solver's allowed tool scope where possible.
5. Enforce the predeclared time/cost limits. Save failures, timeouts, denied tools,
   clarification replies, and stopped runs. Do not retry until a run succeeds and
   then omit the failed attempt. Do not resume another condition's conversation.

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
regression inside an overall average. Set acceptable overhead before paid trials.

Even a fully passing synthetic calibration is only a signal to proceed to paired
historical project trials. Require those trials and a reviewed migration test
before replacing the working installation. With three repetitions, report observed
variation rather than asserting statistical equivalence or enterprise readiness.
