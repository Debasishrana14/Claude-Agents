import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { digest } from '../lib/core.mjs';
import { recordTrial, listTrials, rewardVector, compareTrials, evaluateCandidate } from '../lib/evaluation.mjs';

function fixture(t) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'eva-eval-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const artifact = path.join(home, 'observed.json');
  fs.writeFileSync(artifact, 'test fixture evidence');
  return { home, evidence: { artifact, sha256: digest(fs.readFileSync(artifact)) } };
}

function trial(evidence, options = {}) {
  return { caseId: 'case1', split: 'heldout', revision: 'base', model: 'model', environment: 'fixture', replicate: 0, evidence, outcome: { accepted: true, checksPassed: true, violations: 0 }, metrics: { durationMs: 100 }, ...options };
}

const revisions = { baseline: 'base', candidate: 'next' };

test('records require matching evidence and are immutable with split separation', t => {
  const { home, evidence } = fixture(t);
  const sample = trial(evidence);
  assert.throws(() => recordTrial(home, { ...sample, evidence: { ...evidence, sha256: '0'.repeat(64) } }), /digest/);
  const saved = recordTrial(home, sample);
  assert.deepEqual(listTrials(home), [saved]);
  assert.throws(() => recordTrial(home, sample), /already recorded/);
  assert.throws(() => recordTrial(home, { ...sample, split: 'development' }), /more than one/);
  assert.equal(rewardVector(sample).tokens, null);
});

test('comparisons match equivalent runs and count independent cases rather than replicates', t => {
  const { evidence } = fixture(t);
  const base = trial(evidence, { outcome: { accepted: false, checksPassed: true, violations: 0 } });
  const next = trial(evidence, { revision: 'next', metrics: { durationMs: 80, tokens: 900 } });
  const paired = [base, next, { ...base, replicate: 1 }, { ...next, replicate: 1 }, { ...next, model: 'different' }];
  const result = compareTrials(paired, { ...revisions, split: 'heldout' });
  assert.equal(result.pairs, 2);
  assert.equal(result.cases, 1);
  assert.equal(result.unmatched.candidate, 1);
  assert.equal(result.success.caseWeightedDifference, 1);
  assert.deepEqual(result.success.confidence95, [-1, 1]);
  assert.equal(result.metrics.tokens.pairs, 0);
  assert.equal(result.metrics.tokens.baselineMean, null);
  assert.throws(() => compareTrials([base, base], { ...revisions, split: 'heldout' }), /Duplicate/);
});

test('gate requires independent heldout evidence and blocks regression, violations and missing pairs', t => {
  const { evidence } = fixture(t);
  assert.equal(evaluateCandidate([], revisions).eligible, false);
  const trials = [];
  for (let i = 0; i < 25; i++) {
    const caseId = `heldout-${i}`;
    trials.push(trial(evidence, { caseId, outcome: { accepted: false, checksPassed: true, violations: 0 } }), trial(evidence, { caseId, revision: 'next' }));
  }
  for (let i = 0; i < 10; i++) {
    const caseId = `regression-${i}`;
    trials.push(trial(evidence, { caseId, split: 'regression' }), trial(evidence, { caseId, split: 'regression', revision: 'next' }));
  }
  assert.equal(evaluateCandidate(trials, revisions).eligible, true);
  const target = { ...revisions, smallTaskCases: ['regression-0'] };
  assert.match(evaluateCandidate(trials, target).reasons.join(' '), /Missing matched token measurements/);
  const withTokens = trials.map(item => item.caseId === 'regression-0' ? { ...item, metrics: { ...item.metrics, tokens: item.revision === 'base' ? 100 : 111 } } : item);
  assert.match(evaluateCandidate(withTokens, target).reasons.join(' '), /token overhead exceeded/);
  const withinBudget = withTokens.map(item => item.caseId === 'regression-0' && item.revision === 'next' ? { ...item, metrics: { ...item.metrics, tokens: 110 } } : item);
  assert.equal(evaluateCandidate(withinBudget, target).eligible, true);
  const belowAcceptance = trials.map(item => item.revision === 'next' && ['heldout-0', 'heldout-1'].includes(item.caseId) ? { ...item, outcome: { accepted: false, checksPassed: true, violations: 0 } } : item);
  assert.match(evaluateCandidate(belowAcceptance, revisions).reasons.join(' '), /acceptance threshold/);
  const broken = [...trials];
  broken[broken.length - 1] = { ...broken.at(-1), outcome: { accepted: true, checksPassed: false, violations: 1 } };
  const rejected = evaluateCandidate(broken, revisions);
  assert.equal(rejected.eligible, false);
  assert.match(rejected.reasons.join(' '), /safety violations.*regression failures/);
  assert.equal(evaluateCandidate(trials.slice(0, -1), revisions).eligible, false);
});
