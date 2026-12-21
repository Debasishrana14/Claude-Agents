import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { beginTask, completeTask, runCheck } from '../lib/runtime.mjs';
import { recordFeedback, promoteLesson, revokeLesson, forgetLesson, listLessons, learningContext } from '../lib/learning.mjs';

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'eva-learning-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const home = path.join(root, 'home');
  const workspace = path.join(root, 'one');
  const other = path.join(root, 'two');
  for (const dir of [home, workspace, other]) fs.mkdirSync(dir);
  return { home, workspace, other };
}

test('context prioritizes relevant inferred lessons and keeps explicit preferences', t => {
  const { home, workspace } = fixture(t);
  recordFeedback(home, workspace, { lesson: 'Use concise progress updates.' });
  recordFeedback(home, workspace, { lesson: 'Database migration requires rollback verification.', source: 'attributed-user' });
  recordFeedback(home, workspace, { lesson: 'Check image rendering dimensions.', source: 'attributed-user' });
  recordFeedback(home, workspace, { lesson: 'Database migration requires rollback verification.' });
  const context = learningContext(home, workspace, 'Implement database migration rollback');
  assert.match(context, /concise progress updates/);
  assert.equal(context.match(/Database migration requires rollback verification/g).length, 1);
  assert.doesNotMatch(context, /image rendering/);
  for (let i = 0; i < 20; i++) recordFeedback(home, workspace, { lesson: `${i} ${'preference '.repeat(50)}` });
  assert.ok(learningContext(home, workspace).length < 3500);
});

test('explicit corrections persist with scope, deduplicate, revoke and forget', t => {
  const { home, workspace, other } = fixture(t);
  const local = recordFeedback(home, workspace, { lesson: 'Use PowerShell for project scripts.' });
  assert.equal(recordFeedback(home, workspace, { lesson: local.lesson }).id, local.id);
  const global = recordFeedback(home, workspace, { lesson: 'Use concise progress updates.', scope: 'global' });
  assert.match(learningContext(home, workspace), /PowerShell/);
  assert.doesNotMatch(learningContext(home, other), /PowerShell/);
  assert.match(learningContext(home, other), /concise/);
  assert.throws(() => revokeLesson(home, other, local.id), /scope/);
  revokeLesson(home, workspace, local.id);
  assert.doesNotMatch(learningContext(home, workspace), /PowerShell/);
  assert.equal(listLessons(home, workspace, { includeInactive: true }).length, 2);
  forgetLesson(home, workspace, local.id);
  assert.equal(listLessons(home, workspace, { includeInactive: true }).length, 1);
  assert.equal(listLessons(home, other)[0].id, global.id);
});

test('time-limited lessons retain their history but stop entering context after expiry', t => {
  const { home, workspace } = fixture(t);
  const expiresAt = new Date(Date.now() + 60000).toISOString();
  const lesson = recordFeedback(home, workspace, { lesson: 'Temporary build workaround', expiresAt });
  assert.equal(lesson.expiresAt, expiresAt);
  assert.match(learningContext(home, workspace), /Temporary build workaround/);
  const file = path.join(home, 'eva-harness', 'state', 'learning', 'lessons.json');
  const store = JSON.parse(fs.readFileSync(file, 'utf8'));
  store.lessons[0].expiresAt = '2000-01-01T00:00:00.000Z';
  fs.writeFileSync(file, JSON.stringify(store));
  assert.equal(learningContext(home, workspace), '');
  assert.equal(listLessons(home, workspace, { includeInactive: true }).length, 1);
});

test('self-generated lesson is withheld until a task records failure and successful recovery', t => {
  const { home, workspace, other } = fixture(t);
  const task = beginTask(home, workspace, 'Fix a failing check');
  const lesson = recordFeedback(home, workspace, { lesson: 'Check the file exists before reading it.', source: 'self', taskId: task.id });
  assert.equal(lesson.status, 'pending');
  assert.equal(learningContext(home, workspace), '');
  assert.throws(() => promoteLesson(home, workspace, lesson.id, { taskId: task.id }), /completed/);
  assert.throws(() => recordFeedback(home, other, { lesson: 'Other project', source: 'self', taskId: task.id }), /another workspace/);
  const argv = [process.execPath, '-e', "require('fs').accessSync('expected.txt')"];
  const policy = { maxCheckSeconds: 5 };
  assert.equal(runCheck(home, task.id, argv, policy).check.passed, false);
  fs.writeFileSync(path.join(workspace, 'expected.txt'), 'ok');
  assert.equal(runCheck(home, task.id, argv, policy).check.passed, true);
  completeTask(home, task.id, 'Recovered');
  const approved = promoteLesson(home, workspace, lesson.id, { taskId: task.id });
  assert.equal(approved.status, 'approved');
  assert.equal(approved.evidence.provenance, 'local-command-execution');
  assert.match(learningContext(home, workspace), /Check the file/);
});

test('self-generated lessons cannot self-attest, and likely credentials are rejected', t => {
  const { home, workspace } = fixture(t);
  const task = beginTask(home, workspace, 'Passing task');
  assert.throws(() => recordFeedback(home, workspace, { lesson: 'New lesson', source: 'self', scope: 'global', taskId: task.id }), /project scoped/);
  assert.throws(() => recordFeedback(home, workspace, { lesson: 'Password=unsafe-value' }), /credential/);
  assert.throws(() => recordFeedback(home, workspace, { lesson: 'Unverified', source: 'self' }), /task evidence/);
  const lesson = recordFeedback(home, workspace, { lesson: 'A hypothesis', source: 'self', taskId: task.id });
  runCheck(home, task.id, [process.execPath, '-e', 'process.exit(0)'], { maxCheckSeconds: 5 });
  completeTask(home, task.id, 'Finished');
  assert.throws(() => promoteLesson(home, workspace, lesson.id, { taskId: task.id, verified: true }), /failed check/);
  assert.equal(listLessons(home, workspace).length, 0);
});
