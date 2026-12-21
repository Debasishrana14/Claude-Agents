import path from 'node:path';
import crypto from 'node:crypto';
import { canonical, digest, exists, inside, isSensitivePath, lock, now, readJSON, writeJSON } from './core.mjs';
import { SPECIALISTS, specialistName } from './orchestration.mjs';

const scope = (home, workspace) => path.join(home, 'eva-harness', 'state', 'schedules', digest(canonical(workspace)));
const idPattern = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/;
const claimPattern = /^[a-f0-9-]{36}$/;
const active = task => task.status === 'running';
const terminal = task => ['completed', 'failed', 'cancelled'].includes(task.status) && !(task.status === 'failed' && task.attempts.length < task.maxAttempts);
const overlap = (a, b) => inside(a, b) || inside(b, a);

function requiredText(value, label, max = 4000) {
  if (typeof value !== 'string' || !value.trim() || value.length > max) throw new Error(`Invalid ${label}`);
  return value.trim();
}

function validSession(session) {
  return requiredText(session, 'session', 128);
}

function transaction(home, workspace, operation, write = true) {
  const directory = scope(home, workspace);
  const file = path.join(directory, 'plans.json');
  return lock(directory, () => {
    const state = exists(file) ? readJSON(file) : { schemaVersion: 1, plans: [] };
    for (const plan of state.plans) for (const task of plan.tasks) {
      task.specialist = specialistName(task.specialist) || task.specialist;
    }
    const result = operation(state.plans);
    if (write) writeJSON(file, state);
    return result;
  });
}

function planById(plans, planId) {
  const plan = plans.find(item => item.id === planId);
  if (!plan) throw new Error('Unknown plan in this workspace');
  return plan;
}

function taskById(plan, taskId) {
  const task = plan.tasks.find(item => item.id === taskId);
  if (!task) throw new Error('Unknown task in this plan');
  return task;
}

export function selectSpecialist(skills, writePaths = [], preferred) {
  if (!Array.isArray(skills) || skills.some(skill => typeof skill !== 'string' || !skill)) throw new Error('Invalid required skills');
  const required = [...new Set(skills.map(skill => skill.replace(/^engineering:/, '')))];
  const eligible = Object.entries(SPECIALISTS).filter(([, role]) =>
    role.skills && required.every(skill => role.skills.includes(skill)) &&
    (writePaths.length ? role.access === 'writer' : role.access === 'reader'));
  if (preferred !== undefined) {
    const name = specialistName(preferred);
    if (!eligible.some(([candidate]) => candidate === name)) throw new Error('Specialist lacks required skills or access');
    return name;
  }
  if (eligible.length !== 1) throw new Error(eligible.length ? 'Ambiguous specialist; specify specialist explicitly' : 'No registered specialist matches required skills/access');
  return eligible[0][0];
}

function normalizePaths(workspace, paths) {
  if (!Array.isArray(paths)) throw new Error('Invalid write paths');
  return [...new Set(paths.map(relative => {
    if (typeof relative !== 'string' || !relative.trim() || path.isAbsolute(relative)) throw new Error('Write paths must be workspace relative');
    const absolute = canonical(path.resolve(workspace, relative));
    if (!inside(workspace, absolute) || absolute === workspace || isSensitivePath(absolute) || path.relative(workspace, absolute).split(path.sep).some(part => part.toLowerCase() === '.git')) throw new Error('Invalid write scope');
    return absolute;
  }))];
}

function normalizeTask(workspace, item) {
  if (typeof item?.id !== 'string' || !idPattern.test(item.id)) throw new Error('Invalid task ID');
  const skills = item.skills ?? [];
  const writePaths = normalizePaths(workspace, item.writePaths ?? []);
  const dependsOn = item.dependsOn ?? [];
  if (!Array.isArray(dependsOn) || dependsOn.some(id => typeof id !== 'string') || new Set(dependsOn).size !== dependsOn.length) throw new Error('Invalid dependencies');
  const maxAttempts = item.maxAttempts ?? 2;
  if (!Number.isInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 5) throw new Error('Invalid maximum attempts');
  return {
    id: item.id, objective: requiredText(item.objective, 'task objective'),
    specialist: selectSpecialist(skills, writePaths, item.specialist), skills, writePaths, dependsOn,
    maxAttempts, status: 'pending', attempts: []
  };
}

function validateDag(tasks) {
  const ids = new Set(tasks.map(task => task.id));
  if (ids.size !== tasks.length) throw new Error('Duplicate task IDs');
  const visiting = new Set();
  const visited = new Set();
  function visit(id) {
    if (!ids.has(id)) throw new Error('Unknown dependency');
    if (visiting.has(id)) throw new Error('Cyclic dependencies');
    if (visited.has(id)) return;
    visiting.add(id);
    tasks.find(task => task.id === id).dependsOn.forEach(visit);
    visiting.delete(id);
    visited.add(id);
  }
  tasks.forEach(task => visit(task.id));
}

export function createPlan(home, workspace, session, definition) {
  workspace = canonical(workspace);
  validSession(session);
  if (!Array.isArray(definition.tasks) || !definition.tasks.length || definition.tasks.length > 100) throw new Error('Plan requires 1 to 100 tasks');
  const tasks = definition.tasks.map(item => normalizeTask(workspace, item));
  validateDag(tasks);
  const plan = { id: crypto.randomUUID(), workspace, session, objective: requiredText(definition.objective, 'plan objective'), createdAt: now(), updatedAt: now(), tasks };
  return transaction(home, workspace, plans => { plans.push(plan); return plan; });
}

export function listPlans(home, workspace) {
  return transaction(home, workspace, plans => plans, false);
}

export function getPlan(home, workspace, planId) {
  return transaction(home, workspace, plans => planById(plans, planId), false);
}

function readiness(plans, plan, task) {
  if (active(task) || terminal(task)) return false;
  if (!task.dependsOn.every(id => taskById(plan, id).status === 'completed')) return false;
  return !plans.some(other => other.tasks.some(worker => active(worker) && worker.writePaths.some(owned => task.writePaths.some(requested => overlap(owned, requested)))));
}

export function readyTasks(home, workspace, planId) {
  return transaction(home, workspace, plans => {
    const plan = planById(plans, planId);
    return plan.tasks.filter(task => readiness(plans, plan, task));
  }, false);
}

export function claimTask(home, workspace, planId, taskId, session) {
  validSession(session);
  return transaction(home, workspace, plans => {
    const plan = planById(plans, planId);
    const task = taskById(plan, taskId);
    if (plan.session !== session) throw new Error('Plan belongs to another session; recover it before claiming');
    if (!readiness(plans, plan, task)) throw new Error('Task is not ready (dependencies, attempts, active status or write conflict)');
    // Re-check path containment at claim time to catch changed symlinks.
    for (const assigned of task.writePaths) if (!inside(plan.workspace, assigned) || canonical(assigned) !== assigned) throw new Error('Write scope changed or escaped workspace; recreate the assignment');
    const claim = { id: crypto.randomUUID(), session, startedAt: now(), status: 'running' };
    task.attempts.push(claim);
    task.status = 'running';
    plan.updatedAt = now();
    return { task, claim };
  });
}

function currentClaim(task, claimId) {
  const claim = task.attempts.at(-1);
  if (!active(task) || !claimPattern.test(claimId) || claim?.id !== claimId) throw new Error('Stale or invalid claim');
  return claim;
}

export function attachAgent(home, workspace, planId, taskId, claimId, agentId, session) {
  requiredText(agentId, 'agent ID', 256);
  return transaction(home, workspace, plans => {
    const plan = planById(plans, planId);
    const task = taskById(plan, taskId);
    const claim = currentClaim(task, claimId);
    if (session !== undefined && claim.session !== session) throw new Error('Claim belongs to another session');
    if (claim.agentId && claim.agentId !== agentId) throw new Error('Claim already has an agent');
    if (plans.some(other => other.tasks.some(worker => worker.attempts.some(attempt => attempt !== claim && attempt.session === claim.session && attempt.agentId === agentId)))) throw new Error('Agent already assigned');
    claim.agentId = agentId;
    plan.updatedAt = now();
    return claim;
  });
}

export function registerLaunch(home, workspace, planId, taskId, claimId, session, specialist, toolUseId) {
  requiredText(toolUseId, 'tool use ID', 256);
  return transaction(home, workspace, plans => {
    const plan = planById(plans, planId);
    const task = taskById(plan, taskId);
    const claim = currentClaim(task, claimId);
    if (plan.session !== session || claim.session !== session || task.specialist !== specialist) throw new Error('Assignment session or specialist mismatch');
    if (claim.launchId && claim.launchId !== toolUseId) throw new Error('Assignment already launched');
    if (plans.some(other => other.tasks.some(worker => worker.attempts.some(attempt => attempt !== claim && attempt.session === session && attempt.launchId === toolUseId)))) throw new Error('Native launch already assigned');
    claim.launchId = toolUseId;
    plan.updatedAt = now();
    return claim;
  });
}

export function finishTask(home, workspace, planId, taskId, claimId, outcome, session) {
  if (!['completed', 'failed'].includes(outcome.status)) throw new Error('Invalid task outcome');
  const summary = requiredText(outcome.summary, 'outcome summary');
  const evidence = outcome.evidence === undefined ? undefined : requiredText(outcome.evidence, 'outcome evidence');
  if (outcome.status === 'completed' && !evidence) throw new Error('Completed assignment requires evidence');
  return transaction(home, workspace, plans => {
    const plan = planById(plans, planId);
    const task = taskById(plan, taskId);
    const claim = currentClaim(task, claimId);
    if (session !== undefined && claim.session !== session) throw new Error('Claim belongs to another session');
    if (claim.launchId && !claim.stoppedAt && outcome.confirmedStopped !== true) throw new Error('Reconcile native worker termination before releasing the claim');
    Object.assign(claim, { status: outcome.status, summary, ...(evidence ? { evidence } : {}), finishedAt: now() });
    task.status = outcome.status;
    plan.updatedAt = now();
    return task;
  });
}

export function cancelTask(home, workspace, planId, taskId, reason, session) {
  reason = requiredText(reason, 'cancellation reason');
  return transaction(home, workspace, plans => {
    const plan = planById(plans, planId);
    if (session !== undefined && plan.session !== session) throw new Error('Plan belongs to another session');
    const task = taskById(plan, taskId);
    if (active(task)) throw new Error('Stop and reconcile running worker before cancellation');
    if (terminal(task)) throw new Error('Task already terminal');
    task.status = 'cancelled';
    task.reason = reason;
    plan.updatedAt = now();
    return task;
  });
}

export function recoverTasks(home, workspace, planId, session, options = {}) {
  validSession(session);
  if (options.confirmedStopped !== true) throw new Error('Confirm workers stopped and partial writes reconciled before recovery');
  return transaction(home, workspace, plans => {
    const plan = planById(plans, planId);
    for (const task of plan.tasks.filter(active)) {
      const claim = task.attempts.at(-1);
      Object.assign(claim, { status: 'failed', summary: 'Interrupted worker reconciled by coordinator', finishedAt: now() });
      task.status = 'failed';
    }
    plan.session = session;
    plan.updatedAt = now();
    return plan;
  });
}

export function findAssignment(home, workspace, session, agentId) {
  return transaction(home, workspace, plans => {
    for (const plan of plans) {
      for (const task of plan.tasks) {
        const claim = task.attempts.find(attempt => attempt.session === session && attempt.agentId === agentId);
        if (claim) return { planId: plan.id, taskId: task.id, claim, task };
      }
    }
    return null;
  }, false);
}

// Bind only when the native event supplies an exact launch identifier. Agent
// type or arrival order cannot distinguish concurrently launched workers.
export function bindStartedAgent(home, workspace, session, agentId, specialist, launchId) {
  if (!agentId || !specialist || !launchId) return null;
  requiredText(agentId, 'agent ID', 256);
  requiredText(launchId, 'tool use ID', 256);
  if (!exists(path.join(scope(home, workspace), 'plans.json'))) return null;
  return transaction(home, workspace, plans => {
    const matches = plans.flatMap(plan => plan.tasks.filter(active).map(task => ({ plan, task, claim: task.attempts.at(-1) })))
      .filter(({ task, claim }) => claim.session === session && task.specialist === specialist && claim.launchId === launchId);
    if (matches.length !== 1) return null;
    const { plan, task, claim } = matches[0];
    if (claim.agentId && claim.agentId !== agentId) throw new Error('Launch already bound to a different agent');
    if (plans.some(other => other.tasks.some(worker => worker.attempts.some(attempt => attempt !== claim && attempt.session === session && attempt.agentId === agentId)))) throw new Error('Agent already assigned');
    claim.agentId = agentId;
    plan.updatedAt = now();
    return { planId: plan.id, taskId: task.id, claim, task };
  });
}

export function validateScheduledWrite(home, workspace, session, agentId, target) {
  if (!exists(path.join(scope(home, workspace), 'plans.json'))) return null;
  return transaction(home, workspace, plans => {
    const assignments = plans.flatMap(plan => plan.tasks.flatMap(task => task.attempts.map(claim => ({ task, claim }))));
    const owner = agentId && assignments.find(({ claim }) => claim.session === session && claim.agentId === agentId);
    if (owner && (owner.claim.status !== 'running' || owner.claim.stoppedAt || !owner.task.writePaths.some(owned => canonical(owned) === owned && inside(owned, target)))) return 'Direct write is outside the active specialist assignment';
    const running = assignments.filter(({ task, claim }) => active(task) && claim.status === 'running');
    if (agentId && !owner && running.some(({ claim }) => claim.session === session && claim.launchId && !claim.agentId)) return 'Scheduled launch is awaiting agent attachment; reconcile the native agent ID before writing';
    if (running.some(({ task, claim }) => claim !== owner?.claim && task.writePaths.some(owned => overlap(owned, target)))) return 'Direct write conflicts with another active specialist assignment';
    return null;
  }, false);
}

export function observeAgentStop(home, workspace, session, agentId) {
  return transaction(home, workspace, plans => {
    for (const plan of plans) for (const task of plan.tasks) {
      const claim = task.attempts.find(attempt => attempt.session === session && attempt.agentId === agentId);
      if (claim) {
        claim.stoppedAt ??= now();
        return { planId: plan.id, taskId: task.id, claim };
      }
    }
    return null;
  });
}
