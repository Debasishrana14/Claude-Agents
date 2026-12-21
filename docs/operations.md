# Local execution and deployment

## Operator-controlled quality gates

Run `node /trusted/harness/tools/harness.mjs --workspace CHECKOUT quality-gate --policy POLICY.json`
from a separately administered CI or Windows test runner. Store the runtime,
policy, evaluator scripts and resulting JSON evidence outside candidate control.
Use an absolute executable path in each policy check, with a distinct label and
timeout. For example, replace the following illustrative paths with reviewed
tools on the runner:

```json
{
  "schemaVersion": 1,
  "environment": ["PATH", "SystemRoot", "TEMP", "TMP"],
  "checks": [
    { "label": "build", "argv": ["/trusted/tools/node", "/trusted/checks/build.mjs"], "timeoutSeconds": 300 },
    { "label": "security", "argv": ["/trusted/tools/node", "/trusted/checks/security.mjs"], "timeoutSeconds": 120 },
    { "label": "regression", "argv": ["/trusted/tools/node", "/trusted/checks/regression.mjs"], "timeoutSeconds": 300 }
  ]
}
```

The check process receives only allowlisted environment variables. Commands run
with the candidate checkout as their working directory. Evidence includes source
and policy hashes, exit codes, durations and hashes of bounded output streams.
Use `--show-output` for local troubleshooting when the check output is suitable
for the operator to see; this adds the captured streams to the JSON report.
The runner rejects a changed source fingerprint or policy and fails if any check
fails. Configure actual project build, compiler/static analysis, secret and
dependency scanning, architecture, characterization, and application smoke
checks according to the project. Keep test fixtures and expected results under
operator control. Generated outputs should be outside Git-visible source or in
appropriately ignored build directories.

For native Windows GUI workloads, provision an isolated interactive Windows VM,
restricted account, pinned toolchain, disposable data and application-specific
automation scripts. The same quality gate can invoke those scripts. UI automation
must confirm observed states and clean up launched applications; build success
alone is insufficient. Linux Docker jobs cover compatible headless workloads.
Use OS-level process and network containment for untrusted executables, including
descendant processes. The local command timeout and environment allowlist do not
create that boundary. Configure the CI merge policy and evidence retention with
administrator-owned settings, and test both an intentionally failing change and
an attempted modification of the evaluator before trusting the deployment.

Time-limited lessons can be recorded with `learning record --expires ISO_TIMESTAMP`.
Expired lessons remain available through `learning list --all` for review but are
excluded from normal context. Record reviewer duration, rework duration, reviewer
corrections and escaped regressions in evaluation trial metrics when observed.

`audit-report` emits a workspace-scoped metadata summary containing session and
event counts, tool denials, failures and observed log truncation. It omits task
notes and tool inputs. Export it through the operator-controlled collection path
when needed; native telemetry and protected backend retention remain necessary
for enterprise audit.

For v2 plugin installation and per-clone activation, use [team setup](team-setup.md).
The CLI below is optional operations tooling. Its historical `eva-harness` storage
names are retained for compatibility; they do not select business knowledge.

The harness now has a local Docker job path and explicit clone targeting. These
do not turn every Claude Bash/MCP call into a sandboxed operation. Normal host
checks and isolated jobs are separate execution paths.

## Explicit project checkouts

`projects list` displays locally registered aliases. Examples below use
`main` and `secondary`; register your own names and paths. Registration writes only local
harness state; it does not edit the application or its Git configuration.

```text
node tools/harness.mjs projects list
node tools/harness.mjs --project main project-context
node tools/harness.mjs --project secondary commit-context
node tools/harness.mjs operations-status
```

There is no sticky/default alias. Use either `--project ALIAS` or an explicit
`--workspace PATH`. Task checks still use the task's saved workspace; combining
an existing task ID with another registered clone is rejected. Do not interpret
a test pass in one checkout as evidence for another checkout.

## Isolated jobs

Docker readiness depends on the host. Run `execution-status` and inspect actual
resource controls before use. Driver-double tests do not prove real container
isolation; the Linux CI integration job is configured separately. A workflow
definition is not evidence that a remote run has completed.

An operator must first install/configure a local Linux Docker engine. The harness
does not install virtualization, enable Windows features, restart the machine,
or silently execute jobs on the host. `execution-status` reports readiness.

Copy `deploy/execution.example.json` to the selected Claude config directory's
`eva-harness/execution.json`, review limits, and populate `approvedImages` with
reviewed local immutable image IDs (`sha256:` plus 64 hex characters). An empty
image list authorizes no workload. Treat this file as operator policy. A user
who can run unrestricted host commands or edit this policy is outside this
local control boundary; team deployments need OS-level separation.

The supplied `deploy/Dockerfile.worker` verifies that the timeout tool is present.
Build with `deploy/` as the build context, not the application or user directory:

```text
docker build -f deploy/Dockerfile.worker -t eva-worker-local deploy
docker image inspect --format "{{.Id}}" eva-worker-local
```

Review/pin the base image for production and approve the resulting local image ID.
The worker image must contain the workload's tools and dependencies. No host
`node_modules`, environment files, Git internals, credentials by known sensitive
filenames, or symlink targets are automatically copied. A filename filter is
not a general secret scanner; inspect the proposed source/data scope.

```text
node tools/harness.mjs --project main jobs submit --image sha256:APPROVED_LOCAL_ID -- node path/to/self-contained-workload.mjs
node tools/harness.mjs jobs start JOB_ID
node tools/harness.mjs jobs status JOB_ID
node tools/harness.mjs jobs logs JOB_ID
node tools/harness.mjs jobs cancel JOB_ID
node tools/harness.mjs jobs remove JOB_ID
```

Replace the illustrative image ID and command. Do not submit a whole
application and assume its dependency tree exists in the generic worker image;
prepare an appropriate image or target a bounded self-contained workload.

Submission snapshots a bounded set of files and records hashes, argv, image ID,
limits, and omitted paths. Jobs use copied inputs, not live application mounts;
changed or added snapshot files are rejected before execution. The local owner
can still modify state, so operator separation requires OS-level protection. Source
capture is not an atomic filesystem snapshot, but the manifest records the exact
captured bytes. Each job runs non-root with no network, a read-only root/input
mount, dropped capabilities, no-new-privileges, CPU/memory/swap/PID limits, bounded
tmpfs and Docker logs, and a container-internal GNU timeout. Local Unix socket or
Windows named-pipe contexts are required; remote daemon mounts are rejected.

The container's timeout survives the submitting CLI exiting. Job records survive
restart; `status` reconciles them with the owned container. Lost/created-only jobs
are not assumed successful or automatically executed twice. Unknown/running jobs
consume a concurrency slot until reconciled/cancelled. Exit 124 is classified as
timeout; OOM is reported separately; other forced kills remain failures unless
explicitly cancelled. No application-internal computation checkpoint is invented.

Commands read `/workspace` and can write temporary outputs to `/work` or `/tmp`.
Only bounded stdout/stderr logs are retained by `jobs logs`, with an artifact hash;
arbitrary output trees are not copied to the host. These logs can contain workload
data: keep local state private. The queue, snapshot size/file count, concurrency,
and total retained record count are bounded. `remove` cleans up a non-active owned
container and its local snapshot/logs, without deleting application files. It
refuses to remove active or foreign containers. No unreviewed auto-pruning occurs.

The Docker daemon advertises limits and created-container configuration is
verified before start. Actual enforcement still requires testing on the intended
host. Docker shares the host kernel; stronger hostile-code isolation requires a
VM/microVM or a separately administered execution service. Do not expose a Docker
socket or operator credentials to an untrusted agent.

## Team deployment is prepared, not activated

`deploy/managed-settings.example.json` is a Linux administrator template, not an
installed policy. It intentionally contains an organization UUID placeholder.
Do not deploy it until the real UUID, immutable runtime/Node paths, and telemetry
endpoint are reviewed and configured. Incorrect organization settings can prevent
login. The example is not appropriate to copy unchanged onto Windows.

The template uses native organization-scoped login, managed hooks/permissions,
bypass-mode restrictions, an explicit MCP allowlist, and HTTPS OTLP telemetry
with prompt/tool-content logging disabled. Configure SSO and assign users in the
real Claude organization; this repository cannot create an enterprise identity
provider or obtain organization credentials. Administrator-owned runtime and
policy files must be read-only to users/agents. Managed-only hooks require the
hooks to be deployed in the managed policy, not just a user installation.

Provision an authenticated TLS collector using operator-managed certificates or
native OTLP headers outside source control. Store audit/usage records in a backend
outside user control with appropriate access, retention and deletion protection.
The local metadata logger is not tamper-resistant. A template alone does not
establish protected auditing or verify telemetry delivery.

Before rollout, verify effective settings/login rejection, actual managed hook
execution, permission denials, and telemetry received by the backend on the exact
deployed Claude version. The inspected client was 2.1.220; current documentation
describes behavior changes in later releases, so do not assume current managed
semantics were verified on it. Monitor API errors/latency, permission denials,
resource failures, timeouts, queue age, job state, and cost in the real backend.
Configure quota/alert thresholds from actual workload measurements.

Official interfaces:
[Docker resources](https://docs.docker.com/engine/containers/resource_constraints/),
[container run](https://docs.docker.com/reference/cli/docker/container/run/),
[Claude managed settings](https://code.claude.com/docs/en/managed-settings), and
[Claude monitoring](https://code.claude.com/docs/en/monitoring-usage).

## Security verification in an operator quality gate

Install Gitleaks and OSV-Scanner outside the candidate checkout. Verify release
digests against the upstream release metadata before execution. Use an operator
policy with absolute executable paths and bounded timeouts, adding checks such
as these argument lists after the executable:

- `git --pre-commit --redact=100 --no-banner .` for unstaged changes.
- `git --staged --redact=100 --no-banner .` for staged changes.
- `scan source --offline --lockfile package-lock.json` for npm dependencies.

For committed changes on a review runner, use Gitleaks with `--log-opts` set to
the trusted base-to-candidate commit range. Keep scanner rules and ignore files
under operator control. Refresh the OSV offline database separately using
`--offline --download-offline-databases`, and allowlist
`OSV_SCANNER_LOCAL_DB_CACHE_DIRECTORY` when using a custom cache directory.
Record the database refresh date and retain redacted findings in restricted
storage. Nonzero scanner exits must fail the gate. A clean diff scan covers
only the scanned changes. Use an additional baseline scan when onboarding.

For JavaScript and Angular projects, the starter rules in
`deploy/browser-security-rules.yml` cover dynamic code execution and sanitizer
bypasses. Copy reviewed rules into the protected operator directory and use
`semgrep scan --config ABSOLUTE_RULE_FILE --metrics=off --disable-version-check --error --strict --timeout 20 src projects`.
Review each finding in context. Extend the rule set for the actual project
threat model; these focused rules provide only partial static-analysis coverage.

The harness CI workflow includes a separate secret scan on push and pull
request, with a checksum-pinned Linux Gitleaks executable and runner-generated
default rules. Configure the corresponding required status check in the hosting
organization and protect workflow changes through authorized review. For an
independent gate, invoke the reviewed harness and policy from a separate trusted
runner and retain the source/policy hashes and gate report in protected storage.

For browser applications, include the existing Playwright or equivalent test
suite in the policy, with a loopback-only test server and synthetic fixtures.
Collect pass, fail and skip counts and retain failed traces privately. Run
authenticated workflows against approved non-production fixtures. Keep visual
baselines under review and never update snapshots automatically to clear a gate.

See [Gitleaks](https://github.com/gitleaks/gitleaks) and
[OSV offline scanning](https://google.github.io/osv-scanner/usage/offline-mode/).
