import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { canonical, digest, inside, now } from './core.mjs';
import { fingerprint } from './runtime.mjs';

// This runner uses an operator-selected policy outside the candidate checkout.
// Host isolation and policy file permissions belong to the CI/VM operator.
export function runQualityGate(workspace, policyFile, { includeOutput = false } = {}) {
  workspace = canonical(workspace);
  if (typeof policyFile !== 'string' || !policyFile.trim()) throw new Error('Provide --policy FILE');
  policyFile = canonical(policyFile);
  if (inside(workspace, policyFile)) throw new Error('Quality gate policy must be outside the candidate checkout');
  const policyBytes = fs.readFileSync(policyFile);
  const policy = JSON.parse(policyBytes.toString('utf8').replace(/^\uFEFF/, ''));
  if (policy.schemaVersion !== 1 || !Array.isArray(policy.checks) || !policy.checks.length || policy.checks.length > 30) throw new Error('Invalid quality gate policy');
  const variables = policy.environment ?? [];
  if (!Array.isArray(variables) || variables.some(name => typeof name !== 'string' || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(name))) throw new Error('Invalid quality gate environment allowlist');
  const labels = new Set();
  for (const check of policy.checks) {
    if (!check || !/^[a-z][a-z0-9-]{0,39}$/.test(check.label) || labels.has(check.label) || !Array.isArray(check.argv) || !check.argv.length || check.argv.some(arg => typeof arg !== 'string' || !arg) || !path.isAbsolute(check.argv[0]) || inside(workspace, check.argv[0]) || !fs.statSync(check.argv[0]).isFile() || !Number.isSafeInteger(check.timeoutSeconds) || check.timeoutSeconds < 1 || check.timeoutSeconds > 3600) throw new Error('Invalid quality gate check; use a unique label, external absolute executable and bounded timeout');
    labels.add(check.label);
  }
  const environment = Object.fromEntries(Object.entries(process.env).filter(([name]) => variables.some(allowed => process.platform === 'win32' ? allowed.toLowerCase() === name.toLowerCase() : allowed === name)));
  const policyHash = digest(policyBytes);
  const source = fingerprint(workspace);
  const checks = [];
  for (const check of policy.checks) {
    const started = Date.now();
    const result = spawnSync(check.argv[0], check.argv.slice(1), { cwd: workspace, env: environment, shell: false, windowsHide: true, timeout: check.timeoutSeconds * 1000, maxBuffer: 2 * 1024 * 1024, encoding: 'utf8' });
    let unchanged = false, verificationError = null;
    try { unchanged = fingerprint(workspace) === source && digest(fs.readFileSync(policyFile)) === policyHash; }
    catch (error) { verificationError = error.code || 'VERIFICATION_INPUT_UNAVAILABLE'; }
    checks.push({ label: check.label, commandHash: digest(JSON.stringify(check.argv)), passed: result.status === 0 && !result.error && unchanged, exitCode: result.status, errorCode: result.error?.code ?? null, verificationError, durationMs: Date.now() - started, unchanged, stdoutHash: digest(result.stdout || ''), stderrHash: digest(result.stderr || ''), ...(includeOutput ? { stdout: result.stdout || '', stderr: result.stderr || '' } : {}) });
    if (!unchanged) break;
  }
  return { schemaVersion: 1, at: now(), source, policyHash, passed: checks.length === policy.checks.length && checks.every(check => check.passed), checks, coverage: 'Operator-defined host checks; independent only when the runner, policy and evidence are protected outside candidate control.' };
}
