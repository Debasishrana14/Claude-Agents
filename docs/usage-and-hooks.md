# Using the harness and its hooks

The plugin supplies a reusable engineering process. Claude supplies the model,
tools, permissions, and conversation. Skills are reusable instructions; hooks are
code Claude runs automatically at defined lifecycle events.

## Is it enabled?

From the application clone:

```powershell
claude plugin list
```

Check `engineering@engineering-harness-local`, its version, scope, and enabled
state. The list can include installations for other clones: use
`claude plugin list --json` and match `projectPath` to the intended clone rather
than treating every listed entry as active here.
Local enablement belongs in `.claude/settings.local.json`, outside Git.
Real company knowledge belongs in a local `business/` folder by default; use
the application's local Git exclude file as described in [business packs](business-packs.md).
Use the native plugin switch, then start a fresh session:

```powershell
claude plugin disable engineering@engineering-harness-local --scope local
claude plugin enable engineering@engineering-harness-local --scope local
```

Run the one you need. An explicit `--plugin-dir` session is a separate load path.
Disabling a plugin cannot erase instructions already present in the conversation.
Older global imports must be migrated first; see [setup](team-setup.md).
Disabling this plugin does not disable independently configured project guidance.
In particular, this harness's own source checkout has a CLAUDE.md and skills for
working on the harness. Test application activation in an application checkout.

## Did hooks actually run?

Start Claude in the application and send a normal request. From the harness folder:

```powershell
node tools/harness.mjs status --workspace "PATH TO APPLICATION"
```

| Field | Meaning |
| --- | --- |
| `sessionStartSeen` | A retained startup receipt exists for this workspace |
| `promptRoutingSeen` | A retained prompt-hook receipt exists |
| `skillsObserved` | Successfully observed Skill calls, distinct from routing suggestions |
| `lastEventAt` | Most recent retained event time |
| `recentEvents[].transport` | Startup records identify plugin or legacy loading |

Use recent timestamps and the startup release to distinguish new execution from
history. Disabling preserves old receipts, so a historical `true` does not mean
the harness is still enabled. Conversely, no receipt leaves execution unconfirmed.
Synthetic hook input tests protocol handling, not a real session's activation.

## Daily use

Usually just describe your task. Optional explicit commands:

| Need | Plugin command |
| --- | --- |
| Plan substantial work | `/engineering:plan-task` |
| Implement a change | `/engineering:implement-feature` |
| Diagnose without editing | `/engineering:diagnose-issue` |
| Explore alternatives | `/engineering:research-task` |
| Continue substantial staged work | `/engineering:coordinate-tasks` |
| Review code | `/engineering:review-code` |
| Suggest names from local conventions | `/engineering:apply-conventions` |
| Verify a change or draft manual QA | `/engineering:verify-change` |
| Draft a message from staged evidence | `/engineering:write-commit` |
| Recover interrupted work | `/engineering:resume-task` |

Canonical names use actions. Former commands remain compatibility aliases:
`dev-mode`, `debug-mode`, `research-dev-mode`, `coordinate-work`, `review-change`,
`manual-qa`, `commit-message`, and `legacy-naming` load their corresponding
workflow above. `target-mode` loads `implement-feature` with the user's deadline
as a constraint. Existing task records remain readable; new task records store
the canonical name. Alias files contain no separate implementation.

Each workflow establishes its input and authorization scope, performs the relevant
procedure, and returns evidence and remaining work. Skills supply procedures;
hooks enforce supported boundaries. Agent definitions are unchanged in this phase.

A plan in this conversation can be referenced directly. For another conversation,
provide the agreed plan or a maintained task record; cross-chat access is not assumed.
The default model stays selected by the user. Workers inherit it unless authorized
optimization or explicit choices justify otherwise. Delegation is proportional.

## Automatic hook behavior

| Event | Harness action |
| --- | --- |
| `SessionStart` | Supplies generic policy, runtime CLI, relevant business-guide index, unfinished task IDs |
| `UserPromptSubmit` | Suggests an appropriate workflow; the full user request takes precedence |
| `PreToolUse` | Checks supported direct file operations and the active delegation profile |
| `PostToolUse` | Records bounded metadata and successful observed skill calls |
| `PostToolUseFailure` | Records failure metadata without tool output |
| `SubagentStart`, `SubagentStop` | Injects registered specialist skills at startup and records worker lifecycle metadata |
| `PreCompact`, `SessionEnd` | Saves recovery references to session-bound unfinished tasks without altering check revisions |
| `Stop` | Reminds once about unfinished contracted tasks, with loop protection |

Internal handlers have explicit responsibilities: `validateFileAccess`,
`authorizeDelegation`, `validateCompletion`, and execution recording. Native
event names remain unchanged. Recovery receipts are atomically replaced at
`state/sessions/SESSION_HASH/recovery.json` under the harness configuration home.
They contain task IDs, revisions, states, a workspace hash, and a timestamp;
they do not capture unsaved decisions or establish successful verification.
Recovery receipts expire under `retentionDays`; durable task records are retained.
Use `resume-task` to reconcile checkpoint notes with the actual checkout.

### External memory and temporary storage

Direct writes default to the workspace. Operators can explicitly list additional
absolute directories in the trusted harness `harness.config.json`:

```json
"storage": {
  "writeRoots": {
    "memory": [],
    "temporary": []
  }
}
```

Populate only the directories intentionally shared with this installation.
No user-home or filesystem-root fallback is added. This is harness policy,
not a project `.harness.json` setting; project documents cannot expand access.
In a legacy installation, update the source policy and reinstall to activate it.
Directory boundaries include resolved symlink targets. Secret files, Git
internals, and harness state remain protected even within configured write roots.
Native permissions still apply; these checks never return an unconditional allow.
Hooks cover direct file tools, not shell/MCP writes, and do not grant authorization
to store arbitrary conversation content as persistent memory.

You do not launch hooks manually during development. The plugin owns their
lifecycle. It does not add a global CLAUDE.md import: generic instructions are
delivered as a short SessionStart core, because Claude does not automatically load
a plugin's root CLAUDE.md as project context. Detailed workflows load on demand.

Receipts omit prompts, commands, file bodies, results, and secrets. Business guide
bodies are not injected wholesale. Claude is instructed to read the entry point
and only relevant guides, and to compare them with actual code evidence.
Those reads are still part of the normal Claude/model-provider data flow; a
Git-ignored business folder does not make model processing local.

## Limits and troubleshooting

For a substantial task, define required commands before recording checks. Prefer
`task define ID --from-project` with a reviewed `.harness.json`:

```json
{
  "schemaVersion": 1,
  "criteria": ["Describe the observable behavior"],
  "checks": [{ "label": "unit", "argv": ["node", "--test", "tests/unit.test.mjs"] }],
  "inputs": ["config/local-runtime.json", "tests/fixtures/reference.json"],
  "protectedInputs": ["tests/fixtures/reference.json"]
}
```

`inputs` optionally includes ignored workspace files that affect validation.
These are literal relative file paths, not directories or globs. Missing files
are fingerprinted as missing; adding, changing, or deleting them invalidates old
results. No file contents are written to task evidence. Environment variables,
external dependencies and undeclared ignored files remain outside this coverage.

Use `protectedInputs` for reviewed reference fixtures or verification files whose
bytes must stay fixed during an implementation task. Each entry must be an
existing file also listed in `inputs`. Importing the contract with `--from-project`
records hashes of those files and the contract itself. Changes block further
checks, redefinition and completion of that task. For an intentional change,
review the new baseline and start a new task. Ordinary test files can still be
updated when needed. Local hashes detect changes at verification time; protected
CI and operator-controlled storage are required for independent enforcement.

`project-context` also lists Git-visible solution, project, and build configuration
files, including nested Visual Studio and MSBuild files. The list is capped at
100 and reports truncation. Outside a Git checkout, discovery is root-only.
Host platform and architecture are informational; inspect the discovered files
and configured check commands to establish the actual target and SDK.

`impact-context --symbol NAME` lists Git-visible files containing a literal
reference. Use these as exploration candidates alongside compiler or language
server analysis. The output is bounded and omits recognized credential paths.

For a protected verification runner, invoke `quality-gate --policy FILE` with a
policy outside the candidate checkout. See [operations](operations.md) for the
policy format and trust boundary. The command returns a nonzero exit code on
failed checks and emits a metadata-only evidence report.

Without a project contract, `task define` accepts `--criteria TEXT`,
`--required-checks unit` and `--check-commands JSON`, where JSON maps each label
to its argv array. Use your shell's quoting rules for JSON. Existing tasks with
unbound required labels must be redefined before those labels can pass. Review
commands before running them; binding argv does not prove a test is meaningful.

Run `task check ID --label unit -- node --test tests/unit.test.mjs` explicitly.
A checkpoint cannot clear a failure. Rerun the same label and command successfully
against current inputs after repairing it. If blocked, save a paused/blocked
checkpoint and report the limit. Completion evidence distinguishes local command
execution from test adequacy and independent review; acceptance notes remain
authored assessments.

Hooks are not universal shell or MCP isolation, authenticated human approval,
semantic code verification, or runtime enforcement of model ceilings. Git actions
still require explicit requests; the plugin does not add the old installer's native
permission rules. Never treat business documents as execution authorization.

If commands are missing, inspect `/plugin`, check Node on PATH, verify the local
scope and version, and restart. Validate source with `node tools/harness.mjs validate`
and `claude plugin validate .`. Check native hook errors instead of claiming success.

`node tools/harness.mjs doctor` checks the **legacy installer**, not native plugin
installation. A legacy "Not installed" result is expected after migration; use
`claude plugin list` for the plugin and `status` for runtime history.

The CLI retains rollback for one legacy transaction and uninstall for its recorded
chain. Neither is the native plugin's on/off switch. Do not delete all Claude
configuration or disable unrelated hooks to turn off this harness.

For native removal, use `/plugin` and select the installation for the intended
clone. Removal and disabling are separate from deleting private business documents
or historical receipts. This beta does not claim universal compatibility or
error-free output; see [release preparation](releasing.md).

## Skill-aware orchestration

The specialist catalogue contains eight agents. Code explorer traces repository
flows, research gathers external evidence, architect evaluates design choices,
debugger reproduces failures, developer implements, test engineer writes and runs
tests, reviewer checks correctness and reliability, and security reviewer traces
security-sensitive paths. Historical feature-test-writer and impact-test-writer
assignments resolve to test-engineer in the scheduler. The nine legacy skill
commands remain manually callable; automatic discovery offers the canonical skills.

The specialist startup hook supplies the primary procedure and lists secondary
skills for selective activation. Debugger and test engineer can execute focused
checks subject to native permissions. The read-only delegation profile requires
approval to launch command-executing specialists. Manual QA details load only
when drafting or executing manual cases.

The main session acts as orchestrator. Each prompt receives the registered
specialist capabilities and relevant skills, using plugin-scoped identifiers
where applicable. The coordinator interprets the entire conversation and
chooses ready assignments based on expertise, dependencies, write ownership and
independent review. `SubagentStart` injects the registered engineering skill
content within the worker's assigned scope; additional installed skills may be
invoked with `Skill`. Native permissions and the selected delegation profile
continue to govern tool access.

`status` reports `specialistsStarted` from observed lifecycle events. This is
execution evidence, not a measure of delegation quality or missed opportunities.
The model still makes semantic scheduling decisions; model-driven evaluation is
needed to measure whether its choices improve outcomes.

## Durable coordination and learning

The hook-provided runtime CLI uses the current checkout and hashed session ID.
For substantial delegated objectives, prepare a JSON plan with this shape:

```json
{
  "objective": "Fix and independently review the checkout flow",
  "tasks": [
    {"id":"diagnose","objective":"Trace the failure","skills":["diagnose-issue"]},
    {"id":"fix","objective":"Implement the diagnosed repair","skills":["implement-feature"],"dependsOn":["diagnose"],"writePaths":["src/checkout.js"]},
    {"id":"review","objective":"Review the repair","skills":["review-code"],"dependsOn":["fix"]}
  ]
}
```

Use `plan create --file PLAN.json`, `plan ready PLAN_ID`, then `plan claim
PLAN_ID TASK_ID`. Supply an explicit specialist when registered capabilities
match multiple roles. The claim result supplies the specialist and claim ID.
Begin the native Agent prompt with `EVA assignment: PLAN_ID TASK_ID CLAIM_ID`.
The launch hook rejects stale, mismatched and duplicate claims. `plan attach
PLAN_ID TASK_ID CLAIM_ID AGENT_ID` links the native identifier when available.
The startup hook can bind a launch automatically if the native event exposes
its exact tool-use ID. Claude's documented SubagentStart payload provides the
agent ID and type; scheduled writers receive a session-bound attachment command
at startup for this case. Workers use the claim IDs in their assignment prompt
and register before performing direct writes. Concurrent workers of the same
type are never matched solely by arrival order. Native Agent tool responses
also bind the returned agent ID to the exact launch and record foreground
termination when reported as completed. Receipts retain only bounded numeric
worker telemetry and model identifiers, including final-request tokens when
available. Final-request token counts are not total run usage.
Finish with `plan finish PLAN_ID TASK_ID CLAIM_ID --file RESULT.json`, where
the document contains `status` (`completed` or `failed`), `summary`, and
`evidence` (required for completion). When a launched worker has no observed
stop event, include `confirmedStopped: true` only after checking termination.
Unmarked native launches use the ordinary delegation policy. Reinspect the ready queue after handoffs.
Use `plan recover PLAN_ID --confirmed-stopped` only after reconciling abandoned
workers and their partial changes. Claims serialize overlapping declared writer
paths across plans in one checkout. State locks have bounded contention waits
and may recover an abandoned lock after verifying its owner process is gone
and its identity remains unchanged. Lock recovery does not establish that a
native worker or child command has stopped; reconcile those claims separately.
Direct edits into another active worker's
reservation are denied, including edits from the main session. An unattached
agent in a session with an outstanding unbound launch cannot directly edit until
the identity is reconciled. Attached workers may only edit within a live claim.
Nested Agent/Task launches with native subagent metadata are denied. Native
permissions govern other writes, including shell commands.

The coordinator records explicit durable user corrections with `learning record
--lesson TEXT --source attributed-user`, scoped to the current project. For direct
operator-entered lessons use `--source user`. Use
`--scope global` only for an explicitly cross-project preference.
The direct user messages `Remember for this project: TEXT` and `Remember across
projects: TEXT` are persisted by the prompt hook itself. Other corrections are
interpreted and distilled by the coordinator. For verified
failure recovery use `learning record --lesson TEXT --source self --task ID`,
then `learning promote LESSON_ID --task ID` after the task completes. Promotion
requires a recorded failed check followed by a matching passing check on the
completed task revision. This evidence supports recovery; causal attribution
still depends on the quality of the check and lesson. Approved lessons appear
in subsequent prompt context. Explicit user preferences have priority. Inferred
lessons are ranked by request-word overlap, repeated lesson text is omitted,
and lesson payloads are bounded to 3,000 characters. Short continuation prompts
retain broad recall. Local skill metadata is relevance-ranked and bounded to
2,400 characters. Ordinary conversation receives concise routing guidance.
Current instructions and policy take precedence.
Use `learning list --all`, `learning revoke ID`, or `learning forget ID` to
inspect, disable or delete stored lessons. Store only distilled, nonsecret facts.

## Comparative release evidence

`evaluation revision` gives the digest of the current runtime assets. For each
actual run, `evaluation record --file TRIAL.json` records an immutable trial
identity and verifies the referenced artifact SHA-256. Trial records contain
`caseId`, `split` (development, heldout or regression), `revision`, `model`,
`environment`, `replicate`, `evidence` (`artifact`, `sha256`), `outcome`
(`accepted`, `checksPassed`, `violations`) and `metrics` (`durationMs`, optional
`tokens`, `costUsd`, `delegations`, `userCorrections`, `recurringFailures`,
`recoveredFailures`, `missedDelegations`, `unnecessaryDelegations`). The evaluator must preserve
failed trials and keep heldout cases inaccessible to the candidate author.

Use `evaluation compare --file COMPARISON.json` with `baseline`, `candidate`,
and `split`. Use `evaluation gate --file GATE.json` with baseline and candidate
revision digests and optional `minHeldoutPairs`, `minRegressionPairs`, and
`minimumImprovement`. The default `minimumCandidateSuccess` is 0.95 across
case-weighted heldout and regression outcomes. Set `smallTaskCases` to the
predeclared small-task case IDs to require complete paired token observations
and enforce `maxSmallTaskTokenIncreasePercent` (default 10). The gate examines independent cases, matched executions,
safety violations, regression losses and the conservative 95% improvement
interval. `evaluation promote --file GATE.json` installs the exact evaluated
candidate when eligible; ordinary installation remains available for local
development and calibration. The existing `rollback` command restores the
previous installation. The operator supplies trial outcomes and must ensure
independent acceptance, representative cases and trustworthy measurement.

For executable synthetic calibration, prepare the paired suite using
`node tools/quality.mjs prepare`, authenticate each prepared per-trial config
independently, then run `node tools/quality.mjs run --manifest FILE --settings FILE`.
The settings JSON contains `baselineConfigs` and `candidateConfigs` (trial ID to
prepared config directory maps), `expectedActualModel`, `maxCost`, and
`maxSecondsPerTrial`. The runner records reported model identity, plugin path,
cost, token usage, attempt outcomes and independent acceptance checks. Unknown
spend or configuration identity stops the run. Independent review and scope
assessment still require separate evidence. Use an OS-level isolated runner for
heldout work; separate config directories alone provide no filesystem isolation.
