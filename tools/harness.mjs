import { validateSpecialists } from '../lib/orchestration.mjs';
import fs from 'node:fs';
import { WORKFLOWS, WORKFLOW_ALIASES } from '../lib/workflows.mjs';
import path from 'node:path';
import { ROOT, assets, configHome, digest, loadPolicy, readJSON } from '../lib/core.mjs';
import { doctor, install, rollback, uninstall } from '../lib/install.mjs';
import { commitContext } from '../lib/git-context.mjs';
import { projectContext, projectContract, impactContext, registerProject, registeredProjects, resolveProject } from '../lib/project.mjs';
import { Jobs, executionStatus } from '../lib/jobs.mjs';
import { validatePlugin } from '../lib/plugin.mjs';
import { exportRelease, verifyRelease } from '../lib/release.mjs';
import { auditReport, beginTask, checkpoint, completeTask, defineTask, getTask, listTasks, runCheck, status } from '../lib/runtime.mjs';
import { recordFeedback, promoteLesson, revokeLesson, listLessons, forgetLesson } from '../lib/learning.mjs';
import { createPlan, listPlans, getPlan, readyTasks, claimTask, attachAgent, finishTask, recoverTasks, cancelTask } from '../lib/scheduler.mjs';
import { recordTrial, listTrials, compareTrials, evaluateCandidate } from '../lib/evaluation.mjs';
import { runQualityGate } from '../lib/quality-gate.mjs';

const args = process.argv.slice(2);
function option(name, fallback) {
  const index = args.indexOf(name);
  const separator = args.indexOf('--');
  if (index < 0 || (separator >= 0 && index > separator)) return fallback;
  if (index + 1 >= args.length || args[index + 1].startsWith('--')) throw new Error(`Missing value for ${name}`);
  const value = args[index + 1]; args.splice(index, 2); return value;
}

function validate() {
  loadPolicy(ROOT);
  validateSpecialists(ROOT);
  for (const name of [...WORKFLOWS, ...Object.keys(WORKFLOW_ALIASES)]) {
    if (!fs.existsSync(path.join(ROOT, 'skills', name, 'SKILL.md'))) throw new Error(`Missing registered workflow: ${name}`);
  }
  const counts = {};
  for (const group of ['agents', 'skills', 'rules']) {
    const directory = path.join(ROOT, group === 'rules' ? '.claude/rules' : group);
    const files = (fs.existsSync(directory) ? fs.readdirSync(directory) : []).filter(name => name !== 'synced').map(name => path.join(directory, name, ...(group === 'skills' ? ['SKILL.md'] : [])));
    for (const file of files) {
      const text = fs.readFileSync(file, 'utf8').replaceAll('\r\n', '\n');
      if (!text.startsWith('---\n') || !text.slice(4).includes('\n---\n')) throw new Error(`Missing frontmatter: ${file}`);
      const frontmatter = text.slice(4, text.indexOf('\n---\n', 4));
      const expectedName = group === 'skills' ? path.basename(path.dirname(file)) : path.basename(file, '.md');
      if (group !== 'rules' && frontmatter.match(/^name: ([a-z0-9-]+)$/m)?.[1] !== expectedName) throw new Error(`Frontmatter name must match ${expectedName}: ${file}`);
      if (group !== 'rules' && !/^description: \S.+$/m.test(frontmatter)) throw new Error(`Missing description: ${file}`);
      if (group === 'agents' && !/^model: inherit$/m.test(frontmatter)) throw new Error(`Harness workers must inherit the selected model: ${file}`);
      if (group === 'skills' && /^disable-model-invocation: true$/m.test(frontmatter) !== Object.hasOwn(WORKFLOW_ALIASES, expectedName)) throw new Error(`Incorrect workflow discovery policy: ${file}`);
      if (/[A-Z]:[\\/]/.test(text)) throw new Error(`Machine-specific path: ${file}`);
    }
    counts[group] = files.length;
  }
  return { valid: true, version: readJSON(path.join(ROOT, 'package.json')).version, ...counts, plugin: validatePlugin(ROOT) };
}

try {
  const home = path.resolve(option('--home', configHome()));
  const suppliedWorkspace = option('--workspace');
  const project = option('--project');
  if (project && suppliedWorkspace) throw new Error('Choose either --project or --workspace, not both');
  const workspace = project ? resolveProject(home, project) : path.resolve(suppliedWorkspace || process.cwd());
  const session = option('--session');
  const requested = args.shift() || 'help';
  const command = ['--help', '-h'].includes(requested) ? 'help' : requested;
  let result;
  if (command === 'validate') result = validate();
  else if (command === 'export') { validate(); result = exportRelease(ROOT, option('--output')); }
  else if (command === 'verify-release') result = verifyRelease(option('--directory'), option('--manifest-sha256'));
  else if (command === 'install') { validate(); result = install(ROOT, home, { delegation: option('--delegation'), model: option('--model'), preserveGuidance: args.includes('--preserve-guidance') }); }
  else if (command === 'rollback') result = rollback(home);
  else if (command === 'uninstall') result = uninstall(home);
  else if (command === 'doctor') { result = doctor(ROOT, home); if (result.some(x => x.level === 'fail')) process.exitCode = 1; }
  else if (command === 'status') result = status(home, workspace);
  else if (command === 'audit-report') result = auditReport(home, workspace);
  else if (command === 'learning') {
    const action = args.shift();
    if (action === 'record') result = recordFeedback(home, workspace, { lesson: option('--lesson'), scope: option('--scope', 'project'), source: option('--source', 'attributed-user'), taskId: option('--task'), expiresAt: option('--expires') });
    else if (action === 'list') result = listLessons(home, workspace, { includeInactive: args.includes('--all') });
    else if (action === 'promote') result = promoteLesson(home, workspace, args[0], { taskId: option('--task') });
    else if (action === 'revoke') result = revokeLesson(home, workspace, args[0]);
    else if (action === 'forget') result = forgetLesson(home, workspace, args[0]);
    else throw new Error('Learning actions: record --lesson TEXT [--source attributed-user|user|self] [--scope project] [--task ID], list [--all], promote ID --task ID, revoke ID, forget ID');
  }
  else if (command === 'plan') {
    const action = args.shift();
    if (['create', 'claim', 'attach', 'finish', 'recover', 'cancel'].includes(action) && !/^[a-f0-9]{32}$/.test(session || '')) throw new Error('Use the current session-bound runtime CLI for plan mutations');
    const data = () => readJSON(option('--file'));
    if (action === 'create') result = createPlan(home, workspace, session, data());
    else if (action === 'list') result = listPlans(home, workspace);
    else if (action === 'show') result = getPlan(home, workspace, args[0]);
    else if (action === 'ready') result = readyTasks(home, workspace, args[0]);
    else if (action === 'claim') result = claimTask(home, workspace, args[0], args[1], session);
    else if (action === 'attach') result = attachAgent(home, workspace, args[0], args[1], args[2], args[3], session);
    else if (action === 'finish') result = finishTask(home, workspace, args[0], args[1], args[2], data(), session);
    else if (action === 'recover') result = recoverTasks(home, workspace, args[0], session, { confirmedStopped: args.includes('--confirmed-stopped') });
    else if (action === 'cancel') result = cancelTask(home, workspace, args[0], args[1], option('--reason'), session);
    else throw new Error('Plan actions: create --file JSON, list, show ID, ready ID, claim ID TASK, attach ID TASK CLAIM AGENT, finish ID TASK CLAIM --file JSON, recover ID --confirmed-stopped, cancel ID TASK --reason TEXT');
  }
  else if (command === 'evaluation') {
    const action = args.shift();
    if (action === 'record') result = recordTrial(home, readJSON(option('--file')));
    else if (action === 'list') result = listTrials(home);
    else if (action === 'compare') result = compareTrials(listTrials(home), readJSON(option('--file')));
    else if (action === 'gate') result = evaluateCandidate(listTrials(home), readJSON(option('--file')));
    else if (action === 'revision') result = { revision: digest(JSON.stringify(Object.fromEntries(assets(ROOT).map(file => [file, digest(fs.readFileSync(path.join(ROOT, file)))])))) };
    else if (action === 'promote') {
      const criteria = readJSON(option('--file'));
      const revision = digest(JSON.stringify(Object.fromEntries(assets(ROOT).map(file => [file, digest(fs.readFileSync(path.join(ROOT, file)))]))));
      if (criteria.candidate !== revision) throw new Error('Candidate evidence does not match this release content');
      const gate = evaluateCandidate(listTrials(home), criteria);
      if (!gate.eligible) { result = gate; process.exitCode = 1; }
      else { validate(); result = { gate, installation: install(ROOT, home, { delegation: option('--delegation'), model: option('--model'), expectedRevision: revision }) }; }
    }
    else throw new Error('Evaluation actions: record --file JSON, list, compare --file JSON, gate --file JSON, revision, promote --file JSON');
  }
  else if (command === 'commit-context') result = commitContext(workspace);
  else if (command === 'project-context') result = projectContext(workspace);
  else if (command === 'impact-context') result = impactContext(workspace, option('--symbol'));
  else if (command === 'quality-gate') {
    result = runQualityGate(workspace, option('--policy'), { includeOutput: args.includes('--show-output') });
    if (!result.passed) process.exitCode = 1;
  }
  else if (command === 'execution-status') result = executionStatus(home);
  else if (command === 'operations-status') {
    const jobs = new Jobs(home).list(), counts = Object.create(null);
    for (const job of jobs) counts[job.status] = (counts[job.status] || 0) + 1;
    result = { projects: Object.keys(registeredProjects(home)), execution: executionStatus(home), jobs: { total: jobs.length, byStatus: counts } };
  }
  else if (command === 'projects') {
    const action = args.shift();
    if (action === 'list') result = registeredProjects(home);
    else if (action === 'add') { const directory = option('--path'); result = registerProject(home, args[0], directory); }
    else throw new Error('Projects actions: list, add ALIAS --path CHECKOUT');
  }
  else if (command === 'jobs') {
    const jobs = new Jobs(home), action = args.shift();
    if ((project || suppliedWorkspace) && !['submit', 'list'].includes(action) && args[0] && jobs.get(args[0]).workspace !== workspace) throw new Error('Job belongs to another checkout; use its recorded project');
    if (action === 'submit') {
      const image = option('--image');
      if (args[0] !== '--') throw new Error('Usage: jobs submit --image sha256:ID -- executable arguments');
      result = jobs.submit(workspace, image, args.slice(1));
    } else if (action === 'start') result = jobs.start(args[0]);
    else if (action === 'status') result = jobs.refresh(args[0]);
    else if (action === 'show') result = jobs.get(args[0]);
    else if (action === 'cancel') result = jobs.cancel(args[0]);
    else if (action === 'logs') result = jobs.logs(args[0]);
    else if (action === 'remove') result = jobs.remove(args[0]);
    else if (action === 'list') result = jobs.list();
    else throw new Error('Jobs actions: submit, start, status, show, cancel, logs, remove, list');
  }
  else if (command === 'task') {
    const action = args.shift();
    if ((project || suppliedWorkspace) && args[0] && !['begin', 'list', 'help', '--help', '-h'].includes(action) && getTask(home, args[0]).workspace !== workspace) throw new Error('Task belongs to another checkout; use its recorded project');
    if (action === 'begin') result = beginTask(home, workspace, option('--title'), option('--mode', 'implement-feature'), session);
    else if (action === 'list') result = listTasks(home, workspace);
    else if (action === 'show') result = getTask(home, args[0]);
    else if (action === 'define') {
      const fromProject = args.includes('--from-project');
      if (fromProject) args.splice(args.indexOf('--from-project'), 1);
      const criteria = option('--criteria');
      const labels = option('--required-checks', '');
      const commands = JSON.parse(option('--check-commands', '{}'));
      const project = fromProject ? projectContract(getTask(home, args[0]).workspace) : null;
      if (fromProject && !project.file) throw new Error('No .harness.json (or legacy .eva-harness.json) in the saved task workspace');
      if (project && Object.keys(commands).length) throw new Error('Choose --from-project or --check-commands');
      result = defineTask(home, args[0], project ? [...project.criteria, ...(criteria ? [criteria] : [])] : criteria ? [criteria] : [], project ? project.checks.map(x => x.label) : labels.split(',').filter(Boolean), project ? Object.fromEntries(project.checks.map(x => [x.label, x.argv])) : commands, fromProject);
    }
    else if (['help', '--help', '-h', undefined].includes(action)) result = { actions: ['begin --title TEXT [--mode MODE]', 'list', 'show ID', 'define ID --criteria TEXT --required-checks label,label --check-commands JSON | --from-project', 'checkpoint ID --note TEXT [--status running|paused|blocked|cancelled]', 'check ID [--label NAME] -- executable arguments', 'complete ID --summary TEXT [--skip-reason TEXT] [--acceptance-note TEXT]'] };
    else if (action === 'checkpoint') { const status = option('--status', 'running'); const note = option('--note'); result = checkpoint(home, args[0], note, status, session); }
    else if (action === 'check') {
      const label = option('--label', 'default');
      const separator = args.indexOf('--');
      if (separator !== 1) throw new Error('Usage: task check TASK_ID -- executable arguments');
      result = runCheck(home, args[0], args.slice(separator + 1), loadPolicy(ROOT), label);
      if (!result.check.passed) process.exitCode = 1;
    } else if (action === 'complete') { const summary = option('--summary'); const skip = option('--skip-reason'); const acceptance = option('--acceptance-note'); result = completeTask(home, args[0], summary, skip, acceptance); }
    else throw new Error('Unknown task action');
  } else if (command === 'help') result = {
    usage: 'node tools/harness.mjs COMMAND [--home CLAUDE_CONFIG_DIR] [--workspace PROJECT]',
    distribution: 'export --output PATH prepares an allowlisted public folder without Git history; verify-release --directory PATH [--manifest-sha256 DIGEST] checks the exported artifact',
    enterprise: ['learning record|list|promote|revoke|forget', 'plan create|list|show|ready|claim|attach|finish|recover|cancel', 'evaluation record|list|compare|gate|revision|promote'],
    commands: ['operations-status', 'execution-status', 'projects list | projects add ALIAS --path CHECKOUT', 'jobs submit --image sha256:ID -- executable arguments', 'jobs start|status|show|cancel|logs|remove ID', 'jobs list', 'validate', 'install [--delegation automatic|manual|read-only] [--model sonnet|opus|haiku]', 'doctor', 'status', 'audit-report', 'project-context [--workspace PROJECT]', 'impact-context --symbol NAME', 'quality-gate --policy FILE', 'commit-context [--workspace REPOSITORY]', 'rollback', 'uninstall (legacy installation; all recorded upgrades)', 'task begin --title TEXT [--mode MODE]', 'task list', 'task show ID', 'task define ID --criteria TEXT --required-checks label,label --check-commands JSON | --from-project', 'task checkpoint ID --note TEXT [--status running|paused|blocked|cancelled]', 'task check ID [--label NAME] -- executable arguments', 'task complete ID --summary TEXT [--skip-reason TEXT] [--acceptance-note TEXT]']
  };
  else throw new Error(`Unknown command: ${command}`);
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
} catch (error) {
  process.stderr.write(`Engineering harness: ${error.message}\n`);
  process.exitCode = 1;
}
