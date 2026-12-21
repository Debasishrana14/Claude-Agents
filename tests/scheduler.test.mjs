import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  createPlan, listPlans, getPlan, selectSpecialist, readyTasks, claimTask,
  attachAgent, finishTask, recoverTasks, cancelTask, findAssignment, registerLaunch, observeAgentStop, bindStartedAgent
} from '../lib/scheduler.mjs';

function fixture(t) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'scheduler-'));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const home = path.join(base, 'home');
  const workspace = path.join(base, 'workspace');
  fs.mkdirSync(workspace);
  return { home, workspace };
}

const reader = (id, dependsOn = []) => ({ id, objective: 'Inspect evidence', skills: ['research-task'], dependsOn });
const writer = (id, writePaths, dependsOn = []) => ({ id, objective: 'Implement behavior', skills: ['implement-feature'], writePaths, dependsOn });
const done = { status: 'completed', summary: 'Finished', evidence: 'Reviewed output' };

test('selects specialists from capabilities and validates authorization assumptions', () => {
  assert.equal(selectSpecialist(['research-task']), 'research');
  assert.equal(selectSpecialist(['verify-change'], ['test'], 'impact-test-writer'), 'test-engineer');
  assert.equal(selectSpecialist(['verify-change'], ['test']), 'test-engineer');
  assert.equal(selectSpecialist(['test-development'], ['test']), 'test-engineer');
  assert.equal(selectSpecialist(['explore-code']), 'code-explorer');
  assert.equal(selectSpecialist(['design-architecture']), 'architect');
  assert.equal(selectSpecialist(['review-security']), 'security-reviewer');
  assert.equal(selectSpecialist(['review-reliability']), 'reviewer');
  assert.equal(selectSpecialist(['analyze-performance']), 'debugger');
  assert.throws(() => selectSpecialist(['research-task'], ['src']), /No registered/);
  assert.throws(() => selectSpecialist(['research-task'], [], 'debugger'), /lacks/);
});

test('binds start events only to an exact launch and session', t => {
  const { home, workspace } = fixture(t);
  const plan = createPlan(home, workspace, 'one', { objective: 'Parallel writers', tasks: [writer('a', ['src']), writer('b', ['tests'])] });
  const a = claimTask(home, workspace, plan.id, 'a', 'one');
  const b = claimTask(home, workspace, plan.id, 'b', 'one');
  registerLaunch(home, workspace, plan.id, 'a', a.claim.id, 'one', 'developer', 'tool-a');
  registerLaunch(home, workspace, plan.id, 'b', b.claim.id, 'one', 'developer', 'tool-b');
  assert.equal(bindStartedAgent(home, workspace, 'two', 'worker', 'developer', 'tool-a'), null);
  assert.equal(bindStartedAgent(home, workspace, 'one', 'worker', 'developer', undefined), null);
  assert.equal(bindStartedAgent(home, workspace, 'one', 'worker-b', 'developer', 'tool-b').taskId, 'b');
  assert.equal(bindStartedAgent(home, workspace, 'one', 'worker-a', 'developer', 'tool-a').taskId, 'a');
  assert.throws(() => bindStartedAgent(home, workspace, 'one', 'another-worker', 'developer', 'tool-a'), /already bound/);
});

test('persists a DAG and only claims ready dependency-satisfied work', t => {
  const { home, workspace } = fixture(t);
  const plan = createPlan(home, workspace, 'session-1', { objective: 'Build feature', tasks: [reader('discover'), writer('build', ['src'], ['discover']), reader('independent')] });
  assert.deepEqual(readyTasks(home, workspace, plan.id).map(task => task.id), ['discover', 'independent']);
  assert.throws(() => claimTask(home, workspace, plan.id, 'build', 'session-1'), /not ready/);
  const { claim } = claimTask(home, workspace, plan.id, 'discover', 'session-1');
  attachAgent(home, workspace, plan.id, 'discover', claim.id, 'agent-1');
  assert.equal(findAssignment(home, workspace, 'session-1', 'agent-1').taskId, 'discover');
  assert.throws(() => finishTask(home, workspace, plan.id, 'discover', claim.id, { status: 'completed', summary: 'done' }), /evidence/);
  finishTask(home, workspace, plan.id, 'discover', claim.id, done);
  assert.deepEqual(readyTasks(home, workspace, plan.id).map(task => task.id), ['build', 'independent']);
  assert.equal(getPlan(home, workspace, plan.id).tasks[0].status, 'completed');
  assert.equal(listPlans(home, workspace).length, 1);
});

test('denies conflicting writer claims across plans while allowing independent paths', t => {
  const { home, workspace } = fixture(t);
  const first = createPlan(home, workspace, 'one', { objective: 'First', tasks: [writer('a', ['src'])] });
  const second = createPlan(home, workspace, 'two', { objective: 'Second', tasks: [writer('b', ['src/file.js']), writer('c', ['tests'])] });
  const { claim } = claimTask(home, workspace, first.id, 'a', 'one');
  assert.deepEqual(readyTasks(home, workspace, second.id).map(task => task.id), ['c']);
  assert.throws(() => claimTask(home, workspace, second.id, 'b', 'two'), /not ready/);
  claimTask(home, workspace, second.id, 'c', 'two');
  finishTask(home, workspace, first.id, 'a', claim.id, done);
  assert.deepEqual(readyTasks(home, workspace, second.id).map(task => task.id), ['b']);
});

test('requires explicit recovery, rejects stale claims, and bounds retries', t => {
  const { home, workspace } = fixture(t);
  const plan = createPlan(home, workspace, 'one', { objective: 'Recover', tasks: [reader('a'), reader('b', ['a'])] });
  const { claim } = claimTask(home, workspace, plan.id, 'a', 'one');
  assert.throws(() => claimTask(home, workspace, plan.id, 'b', 'two'), /another session/);
  assert.throws(() => recoverTasks(home, workspace, plan.id, 'two'), /Confirm/);
  recoverTasks(home, workspace, plan.id, 'two', { confirmedStopped: true });
  const next = claimTask(home, workspace, plan.id, 'a', 'two');
  assert.throws(() => finishTask(home, workspace, plan.id, 'a', claim.id, done), /Stale/);
  assert.throws(() => cancelTask(home, workspace, plan.id, 'a', 'cancel'), /Stop/);
  finishTask(home, workspace, plan.id, 'a', next.claim.id, { status: 'failed', summary: 'Retry failed' });
  assert.deepEqual(readyTasks(home, workspace, plan.id), []);
  assert.equal(cancelTask(home, workspace, plan.id, 'b', 'Dependency failed').status, 'cancelled');
});

test('rejects malformed DAGs, out-of-workspace paths and cross-workspace lookup', t => {
  const { home, workspace } = fixture(t);
  assert.throws(() => createPlan(home, workspace, 'one', { objective: 'cycle', tasks: [reader('a', ['b']), reader('b', ['a'])] }), /Cyclic/);
  assert.throws(() => createPlan(home, workspace, 'one', { objective: 'missing', tasks: [reader('a', ['b'])] }), /Unknown dependency/);
  assert.throws(() => createPlan(home, workspace, 'one', { objective: 'escape', tasks: [writer('a', ['../outside'])] }), /Invalid write scope/);
  const plan = createPlan(home, workspace, 'one', { objective: 'valid', tasks: [reader('a')] });
  assert.throws(() => getPlan(home, path.dirname(workspace), plan.id), /Unknown plan/);
});

test('launched claims retain ownership until native termination or reconciliation', t => {
  const { home, workspace } = fixture(t);
  const plan = createPlan(home, workspace, 'one', { objective: 'Parallel workers', tasks: [writer('a', ['src']), writer('b', ['src'])] });
  const { claim } = claimTask(home, workspace, plan.id, 'a', 'one');
  registerLaunch(home, workspace, plan.id, 'a', claim.id, 'one', 'developer', 'tool-1');
  assert.throws(() => attachAgent(home, workspace, plan.id, 'a', claim.id, 'agent-1', 'two'), /another session/);
  attachAgent(home, workspace, plan.id, 'a', claim.id, 'agent-1', 'one');
  assert.throws(() => finishTask(home, workspace, plan.id, 'a', claim.id, done, 'two'), /another session/);
  assert.throws(() => finishTask(home, workspace, plan.id, 'a', claim.id, done, 'one'), /termination/);
  assert.equal(readyTasks(home, workspace, plan.id).length, 0);
  observeAgentStop(home, workspace, 'one', 'agent-1');
  finishTask(home, workspace, plan.id, 'a', claim.id, done, 'one');
  assert.equal(readyTasks(home, workspace, plan.id)[0].id, 'b');
});
