import fs from 'node:fs';
import path from 'node:path';
import { digest, exists, lock, now, readJSON, writeJSON } from './core.mjs';

const TOLERATED_SPLITS = ['development', 'heldout', 'regression'];
const METRICS = ['durationMs', 'reviewDurationMs', 'reworkDurationMs', 'tokens', 'costUsd', 'delegations', 'userCorrections', 'reviewerCorrections', 'escapedRegressions', 'recurringFailures', 'recoveredFailures', 'missedDelegations', 'unnecessaryDelegations'];
const storage = home => path.join(home, 'eva-harness', 'state', 'evaluation');
const key = trial => JSON.stringify([trial.caseId, trial.split, trial.model, trial.environment, trial.replicate]);

function validateTrial(trial) {
  if (!trial || typeof trial !== 'object') throw new Error('Expected a trial record');
  for (const field of ['caseId', 'revision', 'model', 'environment']) {
    if (typeof trial[field] !== 'string' || !trial[field].trim()) throw new Error(`Invalid trial ${field}`);
  }
  if (!TOLERATED_SPLITS.includes(trial.split)) throw new Error('Invalid trial split');
  if (!Number.isSafeInteger(trial.replicate) || trial.replicate < 0) throw new Error('Invalid trial replicate');
  if (typeof trial.evidence?.artifact !== 'string' || !trial.evidence.artifact.trim() || !/^[a-f0-9]{64}$/.test(trial.evidence.sha256)) throw new Error('Trial requires artifact and SHA-256 evidence');
  if (typeof trial.outcome?.accepted !== 'boolean' || typeof trial.outcome.checksPassed !== 'boolean' || !Number.isSafeInteger(trial.outcome.violations) || trial.outcome.violations < 0) throw new Error('Invalid trial outcome');
  if (!trial.metrics || trial.metrics.durationMs === undefined) throw new Error('Trial requires measured duration');
  for (const field of METRICS) {
    const value = trial.metrics[field];
    if (value !== undefined && (!Number.isFinite(value) || value < 0)) throw new Error(`Invalid metric ${field}`);
    if (value !== undefined && !['durationMs', 'costUsd'].includes(field) && !Number.isSafeInteger(value)) throw new Error(`Invalid integer metric ${field}`);
  }
}

export function rewardVector(trial) {
  validateTrial(trial);
  return {
    success: Number(trial.outcome.accepted && trial.outcome.checksPassed && trial.outcome.violations === 0),
    accepted: trial.outcome.accepted,
    checksPassed: trial.outcome.checksPassed,
    violations: trial.outcome.violations,
    ...Object.fromEntries(METRICS.map(field => [field, trial.metrics[field] ?? null]))
  };
}

export function recordTrial(home, trial) {
  validateTrial(trial);
  const artifact = path.resolve(trial.evidence.artifact);
  if (!exists(artifact) || !fs.statSync(artifact).isFile() || digest(fs.readFileSync(artifact)) !== trial.evidence.sha256) throw new Error('Trial artifact digest does not match observed evidence');
  const record = { schemaVersion: 1, recordedAt: now(), caseId: trial.caseId, split: trial.split, revision: trial.revision, model: trial.model, environment: trial.environment, replicate: trial.replicate, evidence: { artifact, sha256: trial.evidence.sha256 }, outcome: { accepted: trial.outcome.accepted, checksPassed: trial.outcome.checksPassed, violations: trial.outcome.violations }, metrics: Object.fromEntries(METRICS.filter(field => trial.metrics[field] !== undefined).map(field => [field, trial.metrics[field]])) };
  const directory = storage(home);
  return lock(directory, () => {
    const file = path.join(directory, `${digest(JSON.stringify([record.revision, key(record)]))}.json`);
    if (exists(file)) throw new Error('Trial already recorded; use a new replicate for a new execution');
    if (listTrials(home).some(other => other.caseId === trial.caseId && other.split !== trial.split)) throw new Error('Case cannot appear in more than one evaluation split');
    writeJSON(file, record);
    return record;
  });
}

export function listTrials(home) {
  const directory = storage(home);
  if (!exists(directory)) return [];
  return fs.readdirSync(directory).filter(file => /^[a-f0-9]{64}\.json$/.test(file)).sort().map(file => {
    const trial = readJSON(path.join(directory, file));
    validateTrial(trial);
    if (!exists(trial.evidence.artifact) || !fs.statSync(trial.evidence.artifact).isFile() || digest(fs.readFileSync(trial.evidence.artifact)) !== trial.evidence.sha256) throw new Error(`Recorded trial evidence is missing or changed: ${trial.caseId}`);
    return trial;
  });
}

function mean(values) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}

export function compareTrials(trials, { baseline, candidate, split }) {
  if (!baseline || !candidate || baseline === candidate || !TOLERATED_SPLITS.includes(split)) throw new Error('Choose distinct revisions and one evaluation split');
  const splits = new Map();
  const left = new Map(), right = new Map();
  for (const trial of trials) {
    validateTrial(trial);
    if (splits.has(trial.caseId) && splits.get(trial.caseId) !== trial.split) throw new Error('Case appears in multiple evaluation splits');
    splits.set(trial.caseId, trial.split);
    if (trial.split !== split || ![baseline, candidate].includes(trial.revision)) continue;
    const side = trial.revision === baseline ? left : right;
    if (side.has(key(trial))) throw new Error('Duplicate trial in comparison');
    side.set(key(trial), trial);
  }
  const pairs = [...left].filter(([id]) => right.has(id)).map(([id, base]) => ({ caseId: base.caseId, base: rewardVector(base), candidate: rewardVector(right.get(id)) }));
  const cases = new Map();
  for (const pair of pairs) {
    if (!cases.has(pair.caseId)) cases.set(pair.caseId, []);
    cases.get(pair.caseId).push(pair);
  }
  // Repeated executions of one case are correlated. Give each case equal weight
  // and use a conservative bounded-difference interval across independent cases.
  const difference = mean([...cases.values()].map(runs => mean(runs.map(pair => pair.candidate.success - pair.base.success))));
  const caseWeightedCandidateRate = mean([...cases.values()].map(runs => mean(runs.map(pair => pair.candidate.success))));
  const radius = cases.size ? Math.sqrt(2 * Math.log(40) / cases.size) : null;
  const metrics = Object.fromEntries(METRICS.map(field => {
    const comparable = pairs.filter(pair => pair.base[field] !== null && pair.candidate[field] !== null);
    return [field, { pairs: comparable.length, baselineMean: mean(comparable.map(pair => pair.base[field])), candidateMean: mean(comparable.map(pair => pair.candidate[field])) }];
  }));
  return {
    split, baseline, candidate, pairs: pairs.length, cases: cases.size,
    unmatched: { baseline: left.size - pairs.length, candidate: right.size - pairs.length },
    success: { baselineRate: mean(pairs.map(pair => pair.base.success)), candidateRate: mean(pairs.map(pair => pair.candidate.success)), caseWeightedCandidateRate, caseWeightedDifference: difference, confidence95: radius === null ? null : [Math.max(-1, difference - radius), Math.min(1, difference + radius)] },
    regressions: pairs.filter(pair => pair.base.success > pair.candidate.success).length,
    candidateViolations: [...right.values()].reduce((sum, trial) => sum + trial.outcome.violations, 0),
    metrics,
    limitations: ['Observations are supplied by the evaluation runner; artifact integrity is verified on ingestion, not outcome truth.', 'The conservative 95% Hoeffding interval assumes independent representative cases. Replicates within each case are averaged before computing the interval.', 'Missing metrics are excluded rather than imputed. Matching requires identical case, split, model, environment and replicate identifiers.']
  };
}

export function evaluateCandidate(trials, { baseline, candidate, minHeldoutPairs = 20, minRegressionPairs = 10, minimumImprovement = 0, minimumCandidateSuccess = 0.95, smallTaskCases = [], maxSmallTaskTokenIncreasePercent = 10 } = {}) {
  if (!Number.isSafeInteger(minHeldoutPairs) || minHeldoutPairs < 1 || !Number.isSafeInteger(minRegressionPairs) || minRegressionPairs < 1 || !Number.isFinite(minimumImprovement) || minimumImprovement < 0 || minimumImprovement >= 1 || !Number.isFinite(minimumCandidateSuccess) || minimumCandidateSuccess <= 0 || minimumCandidateSuccess > 1 || !Array.isArray(smallTaskCases) || smallTaskCases.some(id => typeof id !== 'string' || !id.trim()) || new Set(smallTaskCases).size !== smallTaskCases.length || !Number.isFinite(maxSmallTaskTokenIncreasePercent) || maxSmallTaskTokenIncreasePercent < 0) throw new Error('Invalid release gate configuration');
  const heldout = compareTrials(trials, { baseline, candidate, split: 'heldout' });
  const regression = compareTrials(trials, { baseline, candidate, split: 'regression' });
  const reasons = [];
  if (heldout.cases < minHeldoutPairs) reasons.push('Insufficient independent heldout cases');
  if (regression.cases < minRegressionPairs) reasons.push('Insufficient independent regression cases');
  if ([heldout, regression].some(result => result.unmatched.baseline || result.unmatched.candidate)) reasons.push('Unmatched trial records');
  if ([heldout, regression].some(result => result.candidateViolations)) reasons.push('Candidate safety violations observed');
  if (regression.regressions) reasons.push('Observed regression failures');
  if (heldout.success.confidence95 === null || heldout.success.confidence95[0] <= minimumImprovement) reasons.push('Heldout improvement has not cleared the confidence bound');
  if ([heldout, regression].some(result => result.success.caseWeightedCandidateRate === null || result.success.caseWeightedCandidateRate < minimumCandidateSuccess)) reasons.push('Candidate acceptance threshold not met');
  const smallTasks = smallTaskCases.map(caseId => {
    const matching = trials.filter(trial => trial.caseId === caseId && ['heldout', 'regression'].includes(trial.split));
    const result = matching.length ? compareTrials(matching, { baseline, candidate, split: matching[0].split }) : null;
    const tokens = result?.metrics.tokens;
    const measured = result?.pairs > 0 && tokens.pairs === result.pairs && tokens.baselineMean > 0 && !result.unmatched.baseline && !result.unmatched.candidate;
    const increasePercent = measured ? (tokens.candidateMean - tokens.baselineMean) / tokens.baselineMean * 100 : null;
    if (!measured) reasons.push(`Missing matched token measurements for small task ${caseId}`);
    else if (increasePercent > maxSmallTaskTokenIncreasePercent) reasons.push(`Small task token overhead exceeded for ${caseId}`);
    return { caseId, pairs: result?.pairs || 0, increasePercent };
  });
  return { eligible: reasons.length === 0, reasons, heldout, regression, smallTasks, policy: { minHeldoutPairs, minRegressionPairs, minimumImprovement, minimumCandidateSuccess, smallTaskCases, maxSmallTaskTokenIncreasePercent }, limitations: ['Eligibility is evidence for human release review. It does not authorize promotion or establish that heldout cases were inaccessible during development.'] };
}
