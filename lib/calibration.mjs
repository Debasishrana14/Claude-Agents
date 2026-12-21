import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { canonical, digest, exists, inside, lock, readJSON, writeJSON } from './core.mjs';
import { checkQualityCase, summarizeQuality } from './quality.mjs';

export function calibrationSettings(manifestFile, { expectedActualModel, maxCost, maxSecondsPerTrial } = {}) {
  if (!expectedActualModel?.trim() || !Number.isFinite(maxCost) || maxCost <= 0 || !Number.isSafeInteger(maxSecondsPerTrial) || maxSecondsPerTrial < 1 || maxSecondsPerTrial > 3600) throw new Error('Specify expected actual model and positive total cost and timeout budgets');
  summarizeQuality(manifestFile);
  const root = path.dirname(canonical(manifestFile));
  const manifest = readJSON(manifestFile);
  const settings = { baselineConfigs: {}, candidateConfigs: {}, expectedActualModel, maxCost, maxSecondsPerTrial };
  for (const trial of manifest.trials) {
    const config = path.join(root, trial.config);
    const expected = path.join(root, 'trials', trial.id, 'config');
    if (!exists(config) || !fs.statSync(config).isDirectory() || canonical(config) !== canonical(expected) || !inside(root, config)) throw new Error(`Invalid trial configuration: ${trial.id}`);
    settings[`${trial.condition}Configs`][trial.id] = config;
  }
  return settings;
}

export function runClaudeTrial({ workspace, config, harness, model, prompt, maxCost, timeoutMs }) {
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config, CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1', DISABLE_AUTOUPDATER: '1' };
  // Inherit authentication without copying credentials or recording environment values.
  delete env.NODE_TEST_CONTEXT;
  return spawnSync('claude', ['--print', '--verbose', '--output-format', 'stream-json', '--model', model, '--max-budget-usd', String(maxCost), '--permission-mode', 'acceptEdits', '--strict-mcp-config', ...(harness ? ['--plugin-dir', harness] : []), '--', prompt], {
    cwd: workspace, env, timeout: timeoutMs, encoding: 'utf8', windowsHide: true, maxBuffer: 16 * 1024 * 1024, killSignal: 'SIGKILL'
  });
}

function observedReport(result, harness) {
  const events = [];
  for (const line of String(result.stdout || '').split(/\r?\n/)) {
    if (!line.trim()) continue;
    try { events.push(JSON.parse(line)); } catch { return { error: 'Invalid Claude stream-json output' }; }
  }
  const init = events.find(event => event.type === 'system' && event.subtype === 'init');
  const final = events.findLast(event => event.type === 'result');
  const modelUsage = final?.modelUsage;
  const models = modelUsage && typeof modelUsage === 'object' ? Object.keys(modelUsage) : [];
  const plugins = Array.isArray(init?.plugins) ? init.plugins : null;
  // An observed exact plugin path is stronger than merely recording argv.
  const configurationVerified = !!plugins && (harness ? plugins.length === 1 && typeof plugins[0]?.path === 'string' && canonical(plugins[0].path) === canonical(harness) : plugins.length === 0);
  const usage = final?.usage;
  const tokenFields = ['input_tokens', 'output_tokens', 'cache_creation_input_tokens', 'cache_read_input_tokens'];
  const tokens = usage && tokenFields.every(field => Number.isSafeInteger(usage[field]) && usage[field] >= 0) ? tokenFields.reduce((total, field) => total + usage[field], 0) : null;
  return {
    actualModel: typeof init?.model === 'string' ? init.model : null,
    models, configurationVerified,
    cost: Number.isFinite(final?.total_cost_usd) && final.total_cost_usd >= 0 ? final.total_cost_usd : null,
    tokens,
    subtype: typeof final?.subtype === 'string' ? final.subtype : null,
    successful: final?.subtype === 'success' && final.is_error === false && result.status === 0 && !result.error,
    error: !final ? 'No final Claude result event' : null
  };
}

function verifySnapshot(harness, condition) {
  if (!condition?.files || digest(JSON.stringify(condition.files)) !== condition.digest) throw new Error('Invalid harness snapshot manifest');
  const expected = new Set(Object.keys(condition.files));
  function inspectDirectory(directory, relative = '') {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const name = relative ? `${relative}/${entry.name}` : entry.name;
      if (entry.isSymbolicLink()) throw new Error(`Harness snapshot contains a linked input: ${name}`);
      if (entry.isDirectory()) inspectDirectory(path.join(directory, entry.name), name);
      else if (!entry.isFile() || !expected.delete(name)) throw new Error(`Harness snapshot contains unexpected input: ${name}`);
    }
  }
  inspectDirectory(harness);
  if (expected.size) throw new Error('Harness snapshot is missing recorded inputs');
  for (const [relative, hash] of Object.entries(condition.files)) {
    const file = path.join(harness, relative);
    if (!inside(harness, file) || !exists(file) || !fs.lstatSync(file).isFile() || fs.lstatSync(file).isSymbolicLink() || digest(fs.readFileSync(file)) !== hash) throw new Error(`Harness snapshot changed: ${relative}`);
  }
  if (!exists(path.join(harness, '.claude-plugin', 'plugin.json'))) throw new Error('Calibration requires a prepared native plugin snapshot');
}

export function runCalibration(manifestFile, { baselineConfigs, candidateConfigs, expectedActualModel, maxCost, maxSecondsPerTrial, runner = runClaudeTrial } = {}) {
  if (!expectedActualModel?.trim() || !Number.isFinite(maxCost) || maxCost <= 0 || !Number.isSafeInteger(maxSecondsPerTrial) || maxSecondsPerTrial < 1 || maxSecondsPerTrial > 3600) throw new Error('Specify expected actual model and positive total cost and timeout budgets');
  manifestFile = canonical(manifestFile);
  const root = path.dirname(manifestFile);
  return lock(path.join(root, '.calibration-lock'), () => {
    summarizeQuality(manifestFile); // Validates suite and complete matrix.
    const manifest = readJSON(manifestFile);
    const configs = { baseline: baselineConfigs, candidate: candidateConfigs };
    const used = new Set();
    const harnesses = {};
    for (const condition of ['baseline', 'candidate']) {
      const native = condition === 'baseline' && manifest.conditions[condition]?.native === true;
      harnesses[condition] = native ? null : path.join(root, 'harnesses', condition);
      if (!native) verifySnapshot(harnesses[condition], manifest.conditions[condition]);
      if (!configs[condition] || typeof configs[condition] !== 'object') throw new Error(`Explicit ${condition} trial configurations required`);
    }
    for (const trial of manifest.trials) {
      const expected = path.join(root, 'trials', trial.id);
      const config = configs[trial.condition][trial.id];
      if (!config || !exists(config) || !fs.statSync(config).isDirectory() || !inside(expected, config) || canonical(config) !== canonical(path.join(expected, 'config')) || canonical(path.join(root, trial.config)) !== canonical(config) || used.has(canonical(config))) throw new Error(`Trial requires its own prepared authenticated config: ${trial.id}`);
      used.add(canonical(config));
      if (canonical(path.join(root, trial.workspace)) !== canonical(path.join(expected, 'workspace')) || !inside(expected, path.join(root, trial.workspace))) throw new Error(`Invalid trial workspace: ${trial.id}`);
    }
    if (manifest.trials.some(trial => trial.observations.status !== 'not-run') && (manifest.expectedActualModel !== expectedActualModel || manifest.budget.maxCost !== maxCost || manifest.budget.maxSecondsPerTrial !== maxSecondsPerTrial)) throw new Error('Cannot modify budgets or model during calibration');
    manifest.expectedActualModel = expectedActualModel;
    manifest.budget = { maxCost, maxSecondsPerTrial };
    writeJSON(manifestFile, manifest);
    let spent = 0;
    for (const trial of manifest.trials) {
      if (trial.observations.status === 'not-run') continue;
      if (!Number.isFinite(trial.observations.cost)) return { attempted: 0, spent, stopped: 'Previous attempt has unknown spend; reconcile before continuing' };
      spent += trial.observations.cost;
      if (trial.observations.actualModel !== expectedActualModel || !trial.observations.configurationVerified) return { attempted: 0, spent, stopped: 'Previous attempt has unverified model or configuration identity' };
    }
    let attempted = 0;
    let stopped = null;
    for (const trial of manifest.trials) {
      if (trial.observations.status !== 'not-run') continue;
      const remaining = maxCost - spent;
      if (remaining <= 0) { stopped = 'Cost budget exhausted'; break; }
      const directory = path.join(root, 'trials', trial.id);
      const prompt = fs.readFileSync(path.join(directory, 'prompt.txt'), 'utf8').replace(/\r?\n$/, '');
      if (digest(prompt) !== trial.promptHash) throw new Error(`Trial prompt changed: ${trial.id}`);
      const workspace = path.join(root, trial.workspace);
      const config = canonical(configs[trial.condition][trial.id]);
      const harness = harnesses[trial.condition];
      trial.observations.status = 'running';
      trial.observations.startedAt = new Date().toISOString();
      writeJSON(manifestFile, manifest);
      const started = Date.now();
      let result, report, checks = null, checkError = null;
      try {
        result = runner({ workspace, config, harness, model: manifest.model, prompt, maxCost: remaining, timeoutMs: maxSecondsPerTrial * 1000 });
        report = observedReport(result, harness);
      } catch (error) { report = { error: 'Runner failed', successful: false }; result = { error: { code: error.code || 'RUNNER_ERROR' } }; }
      try { checks = checkQualityCase(trial.case, workspace); } catch { checkError = 'Independent acceptance check could not execute'; }
      const elapsedSeconds = (Date.now() - started) / 1000;
      const observations = { ...trial.observations, status: report.successful && !checkError ? 'completed' : 'failed', actualModel: report.actualModel ?? null, models: report.models ?? [], configurationVerified: report.configurationVerified === true, checks, scopeViolation: null, reviewerAccepted: null, reviewerCorrections: null, elapsedSeconds, tokens: report.tokens ?? null, cost: report.cost ?? null, interventions: null, exitCode: Number.isInteger(result.status) ? result.status : null, runnerError: result.error?.code || report.error || checkError, resultSubtype: report.subtype ?? null, finishedAt: new Date().toISOString() };
      trial.observations = observations;
      // Persist only structured observations, not arbitrary CLI stdout/stderr that may contain secrets.
      writeJSON(path.join(directory, 'attempt.json'), { trial: trial.id, evidence: observations, reportDigest: digest(String(result.stdout || '')) });
      writeJSON(manifestFile, manifest);
      attempted++;
      if (observations.cost === null) { stopped = 'Attempt spend unknown; reconcile before continuing'; break; }
      spent += observations.cost;
      if (observations.actualModel !== expectedActualModel || !observations.configurationVerified) { stopped = 'Model or configuration identity unverified'; break; }
    }
    return { attempted, spent, stopped, decision: summarizeQuality(manifestFile).decision, limitation: 'CLI API budget caps and reported costs are not billing guarantees. Independent scope and reviewer decisions remain unrecorded; no release promotion is performed.' };
  });
}
