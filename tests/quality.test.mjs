import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ROOT, readJSON, writeJSON } from '../lib/core.mjs';
import { cases } from '../benchmarks/code-quality.mjs';
import { materializeCase, prepareQuality, checkQualityCase, summarizeQuality } from '../lib/quality.mjs';

function fixture(t) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'quality protocol '));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  return base;
}

for (const item of cases) test(`quality acceptance checks reject seeded ${item.id} bug and accept reference`, t => {
  const base = fixture(t), workspace = path.join(base, 'workspace');
  materializeCase(workspace, item);
  assert.equal(checkQualityCase(item.id, workspace).passed, false);
  materializeCase(workspace, item, true);
  assert.equal(checkQualityCase(item.id, workspace).passed, true);
});

test('comparison starts unrun, alternates paired order, and keeps answers outside workspaces', t => {
  const base = fixture(t), output = path.join(base, 'comparison');
  const result = prepareQuality({ baseline: ROOT, candidate: ROOT, output, model: 'opus[1m]', repeats: 2 });
  assert.equal(result.trials, cases.length * 4);
  assert.equal(summarizeQuality(path.join(output, 'manifest.json')).decision, 'insufficient-evidence');
  const manifest = readJSON(path.join(output, 'manifest.json'));
  assert.equal(manifest.trials[0].condition, 'baseline');
  assert.equal(manifest.trials[2].condition, 'candidate');
  for (const trial of manifest.trials) {
    const files = fs.readdirSync(path.join(output, trial.workspace));
    assert.deepEqual(files.sort(), ['README.md', 'src']);
    assert.deepEqual(fs.readdirSync(path.join(output, trial.config)), []);
  }
  assert.equal(fs.existsSync(path.join(output, 'harnesses', 'candidate', 'benchmarks')), false);
  assert.throws(() => prepareQuality({ baseline: ROOT, candidate: ROOT, output, model: 'opus[1m]' }), /new directory/);
});

test('candidate regression holds rollout; missing trials cannot make a passing report', t => {
  const base = fixture(t), output = path.join(base, 'comparison');
  prepareQuality({ baseline: ROOT, candidate: ROOT, output, model: 'opus[1m]', repeats: 1 });
  const file = path.join(output, 'manifest.json'), manifest = readJSON(file);
  const candidate = manifest.trials.find(t => t.condition === 'candidate');
  const baseline = manifest.trials.find(t => t.condition === 'baseline' && t.case === candidate.case);
  baseline.observations.checks = { passed: true };
  candidate.observations.checks = { passed: false };
  baseline.observations.tokens = 100;
  candidate.observations.tokens = 110;
  writeJSON(file, manifest);
  assert.equal(summarizeQuality(file).decision, 'hold');
  assert.deepEqual(summarizeQuality(file).regressions, [candidate.id]);
  assert.deepEqual(summarizeQuality(file).byCase.find(item => item.case === candidate.case).metrics.tokens, { pairs: 1, baseline: 100, candidate: 110, changePercent: 10 });
  manifest.trials.pop(); writeJSON(file, manifest);
  assert.throws(() => summarizeQuality(file), /trial matrix/);
});

test('acceptance evaluation rejects source directory links', t => {
  const base = fixture(t), workspace = path.join(base, 'workspace'), outside = path.join(base, 'outside');
  fs.mkdirSync(workspace); fs.mkdirSync(outside);
  fs.symlinkSync(outside, path.join(workspace, 'src'), process.platform === 'win32' ? 'junction' : 'dir');
  assert.throws(() => checkQualityCase(cases[0].id, workspace), /cannot be linked/);
});

test('passing calibration requires recorded model identity, budget, checks, and independent review', t => {
  const base = fixture(t), output = path.join(base, 'comparison');
  prepareQuality({ baseline: ROOT, candidate: ROOT, output, model: 'opus[1m]', repeats: 1 });
  const file = path.join(output, 'manifest.json'), manifest = readJSON(file);
  manifest.expectedActualModel = 'provider-observed-opus-id';
  manifest.budget = { maxCost: 10, maxSecondsPerTrial: 120 };
  for (const trial of manifest.trials) trial.observations = { status: 'completed', actualModel: manifest.expectedActualModel, configurationVerified: true, checks: { case: trial.case, suiteDigest: manifest.suiteDigest, sourceDigest: 'a'.repeat(64), passed: true }, scopeViolation: false, reviewerAccepted: true, reviewerCorrections: 0 };
  writeJSON(file, manifest);
  assert.equal(summarizeQuality(file).decision, 'synthetic-calibration-passed');
  manifest.trials[0].observations.actualModel = 'different-model'; writeJSON(file, manifest);
  assert.equal(summarizeQuality(file).decision, 'insufficient-evidence');
  manifest.trials[0].observations.actualModel = manifest.expectedActualModel;
  manifest.trials[0].observations.reviewerAccepted = null; writeJSON(file, manifest);
  assert.equal(summarizeQuality(file).decision, 'insufficient-evidence');
});
