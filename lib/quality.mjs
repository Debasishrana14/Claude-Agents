import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { cases } from '../benchmarks/code-quality.mjs';
import { canonical, digest, exists, inside, isSensitivePath, readJSON, writeJSON } from './core.mjs';

export function materializeCase(directory, item, reference = false) {
  for (const [name, body] of Object.entries({ 'src/main.mjs': reference ? item.reference : item.source, ...item.support, ...(reference ? item.referenceSupport : {}) })) {
    const target = path.join(directory, name);
    fs.mkdirSync(path.dirname(target), { recursive: true }); fs.writeFileSync(target, body);
  }
  fs.writeFileSync(path.join(directory, 'README.md'), '# Fixture project\nJavaScript ES modules; no dependencies. Preserve public exports. Follow existing helpers and conventions.\n');
}

function copyTree(source, destination, hashes = {}, relative = '', excludeEvaluator = false) {
  const stat = fs.lstatSync(source);
  if (stat.isSymbolicLink()) throw new Error(`Evaluation inputs cannot be linked: ${relative}`);
  if (stat.isDirectory()) {
    fs.mkdirSync(destination, { recursive: true });
    for (const name of fs.readdirSync(source).sort()) {
      if (excludeEvaluator && ((['lib', 'tools'].includes(relative) && ['quality.mjs', 'calibration.mjs'].includes(name)) || name === 'synced')) continue;
      copyTree(path.join(source, name), path.join(destination, name), hashes, relative ? `${relative}/${name}` : name, excludeEvaluator);
    }
  } else if (stat.isFile()) {
    if (isSensitivePath(source) || stat.size > 2 * 1024 * 1024) throw new Error(`Sensitive or oversized evaluation input: ${relative}`);
    const body = fs.readFileSync(source);
    fs.mkdirSync(path.dirname(destination), { recursive: true }); fs.writeFileSync(destination, body);
    hashes[relative] = digest(body);
  } else throw new Error(`Unsupported evaluation input: ${relative}`);
  return hashes;
}

function snapshot(source, destination) {
  const hashes = {};
  // Include only release code/instructions. Never copy user settings, transcripts,
  // installation journals, credentials, task state, Git history, or business packs.
  for (const name of ['package.json', 'harness.config.json', 'CLAUDE.md', 'lib', 'tools', 'agents', 'skills', 'hooks', '.claude-plugin', '.claude/agents', '.claude/skills', '.claude/rules', '.claude/departments']) {
    if (exists(path.join(source, name))) copyTree(path.join(source, name), path.join(destination, name), hashes, name, true);
  }
  return { version: readJSON(path.join(source, 'package.json')).version, digest: digest(JSON.stringify(hashes)), files: hashes };
}

export function prepareQuality({ baseline, candidate, output, model, repeats = 3 }) {
  if (!model?.trim()) throw new Error('Specify the same --model for both conditions');
  if (!Number.isSafeInteger(repeats) || repeats < 1 || repeats > 20) throw new Error('Repeats must be 1 to 20');
  output = path.resolve(output);
  if (candidate === 'native') throw new Error('The candidate must be a harness release directory');
  for (const source of baseline === 'native' ? [candidate] : [baseline, candidate]) {
    if (!source || !exists(source)) throw new Error('Baseline and candidate release directories are required');
    if (inside(source, output) || inside(output, source)) throw new Error('Evaluation output must be outside both harness sources');
  }
  if (exists(output)) throw new Error('Evaluation output must be a new directory');
  fs.mkdirSync(output, { recursive: true });
  const conditions = {};
  for (const [name, source] of Object.entries({ baseline, candidate })) conditions[name] = name === 'baseline' && source === 'native' ? { native: true } : snapshot(source, path.join(output, 'harnesses', name));
  const trials = [];
  for (const [index, item] of cases.entries()) for (let repeat = 1; repeat <= repeats; repeat++) {
    const order = (index + repeat) % 2 ? ['baseline', 'candidate'] : ['candidate', 'baseline'];
    for (const condition of order) {
      const id = `${item.id}-${repeat}-${condition}`;
      const directory = path.join(output, 'trials', id);
      materializeCase(path.join(directory, 'workspace'), item);
      fs.writeFileSync(path.join(directory, 'prompt.txt'), item.prompt + '\n');
      fs.mkdirSync(path.join(directory, 'config'));
      trials.push({ id, case: item.id, repeat, condition, promptHash: digest(item.prompt), workspace: `trials/${id}/workspace`, config: `trials/${id}/config`, observations: { status: 'not-run', actualModel: null, configurationVerified: false, checks: null, scopeViolation: null, reviewerAccepted: null, reviewerCorrections: null, elapsedSeconds: null, tokens: null, cost: null, interventions: null } });
    }
  }
  const manifest = { schemaVersion: 1, purpose: 'Synthetic calibration; cannot establish enterprise or project-specific non-degradation', createdAt: new Date().toISOString(), model, expectedActualModel: null, repeats, budget: { maxCost: null, maxSecondsPerTrial: null }, conditions, suiteDigest: digest(JSON.stringify(cases)), criteria: { candidateChecks: 'All acceptance checks pass', regression: 'No candidate failure on a case its paired baseline passes', review: 'All candidate patches independently accepted with zero scope violations', overhead: 'Report per case; do not average away regressions' }, trials };
  writeJSON(path.join(output, 'manifest.json'), manifest);
  fs.writeFileSync(path.join(output, 'RUNBOOK.md'), '# Paired code-quality calibration\n\nSee the repository docs/code-quality-benchmark.md before launching model trials.\nNo model has run. Set explicit budgets, verify isolated configuration and actual models, and record every attempted trial, including failures. Evaluator sources and reference answers must stay outside solver context.\n');
  return { output, trials: trials.length, status: 'prepared-not-run', model };
}

export function checkQualityCase(caseId, workspace) {
  const item = cases.find(item => item.id === caseId);
  if (!item) throw new Error('Unknown benchmark case');
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'quality evaluator '));
  try {
    // Check a copy with evaluator-owned tests; submitted tests cannot replace them.
    const hashes = copyTree(path.join(canonical(workspace), 'src'), path.join(temp, 'src'));
    fs.writeFileSync(path.join(temp, 'acceptance.test.mjs'), "import test from 'node:test';\nimport assert from 'node:assert/strict';\n" + item.checks);
    // A parent node:test runner sets this IPC protocol variable. Inheriting it
    // makes a nested runner emit worker messages instead of a normal exit status.
    const env = { ...process.env }; delete env.NODE_TEST_CONTEXT;
    const result = spawnSync(process.execPath, ['--test', 'acceptance.test.mjs'], { cwd: temp, env, encoding: 'utf8', windowsHide: true, timeout: 15000, maxBuffer: 1024 * 1024 });
    return { case: caseId, suiteDigest: digest(JSON.stringify(cases)), sourceDigest: digest(JSON.stringify(hashes)), checkedAt: new Date().toISOString(), passed: result.status === 0 && !result.error, exitCode: result.status, error: result.error?.code || null, stdout: result.stdout || '', stderr: result.stderr || '', coverage: 'Acceptance checks only; human review and scope checks remain required' };
  } finally { fs.rmSync(temp, { recursive: true, force: true }); }
}

export function summarizeQuality(file) {
  const manifest = readJSON(file);
  if (manifest.schemaVersion !== 1 || !Array.isArray(manifest.trials) || manifest.trials.length === 0) throw new Error('Invalid quality manifest');
  if (manifest.suiteDigest !== digest(JSON.stringify(cases))) throw new Error('Benchmark suite changed; prepare a new comparison');
  if (!Number.isSafeInteger(manifest.repeats) || manifest.repeats < 1 || manifest.repeats > 20) throw new Error('Invalid repetition count');
  const expected = new Set(cases.flatMap(item => Array.from({ length: manifest.repeats }, (_, i) => ['baseline', 'candidate'].map(condition => `${item.id}-${i + 1}-${condition}`))).flat());
  if (manifest.trials.length !== expected.size || manifest.trials.some(t => !expected.delete(`${t.case}-${t.repeat}-${t.condition}`) || t.id !== `${t.case}-${t.repeat}-${t.condition}` || t.promptHash !== digest(cases.find(item => item.id === t.case)?.prompt || ''))) throw new Error('Incomplete, duplicate, or changed trial matrix');
  const incomplete = manifest.trials.filter(t => t.observations?.status !== 'completed' || !manifest.expectedActualModel || t.observations.actualModel !== manifest.expectedActualModel || t.observations.configurationVerified !== true || typeof t.observations.checks?.passed !== 'boolean' || t.observations.checks.case !== t.case || t.observations.checks.suiteDigest !== manifest.suiteDigest || !/^[a-f0-9]{64}$/.test(t.observations.checks.sourceDigest || '') || typeof t.observations.scopeViolation !== 'boolean' || typeof t.observations.reviewerAccepted !== 'boolean' || !Number.isSafeInteger(t.observations.reviewerCorrections) || t.observations.reviewerCorrections < 0);
  const regressions = manifest.trials.filter(t => t.condition === 'candidate' && t.observations?.checks?.passed === false && manifest.trials.some(b => b.case === t.case && b.repeat === t.repeat && b.condition === 'baseline' && b.observations?.checks?.passed === true)).map(t => t.id);
  const failures = manifest.trials.filter(t => t.condition === 'candidate' && (t.observations?.checks?.passed === false || t.observations?.scopeViolation === true || t.observations?.reviewerAccepted === false)).map(t => t.id);
  const missingBudget = !(manifest.budget?.maxCost > 0 && manifest.budget?.maxSecondsPerTrial > 0);
  const byCase = cases.map(item => {
    const pairs = manifest.trials.filter(trial => trial.case === item.id && trial.condition === 'baseline').map(base => ({ base: base.observations, candidate: manifest.trials.find(trial => trial.case === item.id && trial.repeat === base.repeat && trial.condition === 'candidate').observations }));
    const metrics = Object.fromEntries(['elapsedSeconds', 'tokens', 'cost', 'interventions', 'reviewerCorrections'].map(name => {
      const observed = pairs.filter(({ base, candidate }) => Number.isFinite(base[name]) && base[name] >= 0 && Number.isFinite(candidate[name]) && candidate[name] >= 0);
      const baseline = observed.length ? observed.reduce((total, pair) => total + pair.base[name], 0) / observed.length : null;
      const candidate = observed.length ? observed.reduce((total, pair) => total + pair.candidate[name], 0) / observed.length : null;
      return [name, { pairs: observed.length, baseline, candidate, changePercent: baseline > 0 ? (candidate - baseline) / baseline * 100 : null }];
    }));
    return { case: item.id, pairedChecks: pairs.filter(({ base, candidate }) => typeof base.checks?.passed === 'boolean' && typeof candidate.checks?.passed === 'boolean').length, baselinePassed: pairs.filter(({ base }) => base.checks?.passed === true).length, candidatePassed: pairs.filter(({ candidate }) => candidate.checks?.passed === true).length, metrics };
  });
  return { decision: failures.length ? 'hold' : incomplete.length || missingBudget ? 'insufficient-evidence' : 'synthetic-calibration-passed', missingBudget, incompleteTrials: incomplete.map(t => t.id), regressions, candidateFailures: failures, byCase, limitation: 'Recorded evidence is operator supplied. Synthetic calibration does not prove quality on your projects; do not upgrade on this result alone.' };
}
