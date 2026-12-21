import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ROOT, readJSON } from '../lib/core.mjs';
import { materializeCase, prepareQuality } from '../lib/quality.mjs';
import { cases } from '../benchmarks/code-quality.mjs';
import { calibrationSettings, runCalibration } from '../lib/calibration.mjs';

function fixture(t, baseline = ROOT) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'calibration-test-'));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const output = path.join(base, 'comparison');
  prepareQuality({ baseline, candidate: ROOT, output, model: 'opus', repeats: 1 });
  const file = path.join(output, 'manifest.json');
  const manifest = readJSON(file);
  const options = { baselineConfigs: {}, candidateConfigs: {}, expectedActualModel: 'provider-model', maxCost: 1, maxSecondsPerTrial: 10 };
  for (const trial of manifest.trials) options[`${trial.condition}Configs`][trial.id] = path.join(output, trial.config);
  return { file, manifest, options, output };
}

test('native baseline runs without a plugin and requires observed empty plugin inventory', t => {
  const { file, options } = fixture(t, 'native');
  assert.deepEqual(calibrationSettings(file, options), options);
  const result = runCalibration(file, { ...options, runner: input => {
    assert.equal(input.harness, null);
    materializeCase(input.workspace, cases.find(item => input.prompt === item.prompt), true);
    return { status: 0, stdout: [ { type: 'system', subtype: 'init', model: 'provider-model', plugins: [] }, { type: 'result', subtype: 'success', is_error: false, total_cost_usd: 1 } ].map(event => JSON.stringify(event)).join('\n') };
  } });
  assert.equal(result.attempted, 1);
  assert.equal(readJSON(file).trials[0].observations.configurationVerified, true);
});

function report(harness, cost) {
  return { status: 0, stdout: [ { type: 'system', subtype: 'init', model: 'provider-model', plugins: [{ path: harness }] }, { type: 'result', subtype: 'success', is_error: false, total_cost_usd: cost, usage: { input_tokens: 10, output_tokens: 4, cache_creation_input_tokens: 0, cache_read_input_tokens: 2 } } ].map(event => JSON.stringify(event)).join('\n') };
}

test('runs explicit trial configs with real acceptance checks and preserves missing review', t => {
  const { file, options, output } = fixture(t);
  const calls = [];
  const result = runCalibration(file, { ...options, runner: input => {
    calls.push(input);
    const item = cases.find(item => input.prompt === item.prompt);
    materializeCase(input.workspace, item, true);
    return report(input.harness, 0.6);
  } });
  assert.equal(result.attempted, 2);
  assert.equal(result.stopped, 'Cost budget exhausted');
  assert.equal(calls[1].maxCost, 0.4);
  assert.notEqual(calls[0].config, calls[1].config);
  const saved = readJSON(file);
  assert.equal(saved.trials[0].observations.checks.passed, true);
  assert.equal(saved.trials[0].observations.reviewerAccepted, null);
  assert.equal(saved.trials[0].observations.configurationVerified, true);
  assert.equal(result.decision, 'insufficient-evidence');
  assert.equal(fs.existsSync(path.join(output, 'trials', saved.trials[0].id, 'attempt.json')), true);
});

test('failed or interrupted trial keeps evidence and prevents unbounded continuation', t => {
  const { file, options } = fixture(t);
  const result = runCalibration(file, { ...options, runner: () => ({ error: { code: 'ETIMEDOUT' }, status: null, stdout: '' }) });
  assert.equal(result.attempted, 1);
  assert.match(result.stopped, /unknown/);
  const saved = readJSON(file);
  assert.equal(saved.trials[0].observations.status, 'failed');
  assert.equal(saved.trials[0].observations.runnerError, 'ETIMEDOUT');
  assert.equal(runCalibration(file, { ...options, runner: () => assert.fail('must not retry') }).attempted, 0);
});

test('rejects missing or shared config before launching any solver', t => {
  const { file, options, manifest } = fixture(t);
  const first = manifest.trials[0];
  options[`${first.condition}Configs`][first.id] = ROOT;
  assert.throws(() => runCalibration(file, { ...options, runner: () => assert.fail('must not launch') }), /own prepared authenticated config/);
});

test('rejects additional solver-visible plugin files before launching any trial', t => {
  const { file, options, output } = fixture(t);
  fs.writeFileSync(path.join(output, 'harnesses', 'candidate', 'agents', 'unexpected.md'), 'Unrecorded worker');
  assert.throws(() => runCalibration(file, { ...options, runner: () => assert.fail('must not launch') }), /unexpected input/);
});
