import { WORKFLOWS, WORKFLOW_ALIASES, resolveWorkflow } from './workflows.mjs';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const digest = value => crypto.createHash('sha256').update(value).digest('hex');
export const readJSON = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
export const configHome = () => path.resolve(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'));
export const now = () => new Date().toISOString();

// Used by staged evidence and isolated-job snapshots; keep their exclusions aligned.
export function isSensitivePath(file) {
  const name = path.basename(file).toLowerCase();
  const parts = file.toLowerCase().split(/[\\/]/);
  return /^\.env(?:\.|$)/.test(name) || ['.credentials.json', '.npmrc', '.pypirc', 'id_rsa', 'id_ed25519', '.netrc', '_netrc'].includes(name) || /\.(pem|key|p12|pfx)$/.test(name) || parts.includes('.ssh') || parts.includes('.aws') || parts.includes('.gnupg');
}

export function atomicWrite(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const temp = `${file}.${crypto.randomUUID()}.tmp`;
  try {
    fs.writeFileSync(temp, value, { mode: 0o600, flag: 'wx' });
    fs.renameSync(temp, file);
  } finally {
    if (fs.existsSync(temp)) fs.unlinkSync(temp);
  }
}

export const writeJSON = (file, value) => atomicWrite(file, `${JSON.stringify(value, null, 2)}\n`);
export function exists(file) {
  try { fs.lstatSync(file); return true; } catch (e) { if (e.code === 'ENOENT') return false; throw e; }
}

export function canonical(file) {
  const absolute = path.resolve(file);
  if (exists(absolute)) return fs.realpathSync(absolute);
  const parent = path.dirname(absolute);
  return parent === absolute ? absolute : path.join(canonical(parent), path.basename(absolute));
}

export function inside(parent, child) {
  const relative = path.relative(canonical(parent), canonical(child));
  return relative === '' || (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative));
}

function reclaimDeadLock(file) {
  // Serialize recovery attempts independently of the stale owner. Never infer
  // death from age: long-running checks can legitimately hold a lock for minutes.
  const recovery = `${file}.recovery`;
  let fd;
  try { fd = fs.openSync(recovery, 'wx', 0o600); }
  catch (error) {
    if (['EEXIST', 'EPERM'].includes(error.code)) return false;
    throw error;
  }
  try {
    let owner, stat;
    try {
      stat = fs.lstatSync(file);
      if (!stat.isFile()) return false;
      owner = readJSON(file);
    } catch (error) {
      if (error.code === 'ENOENT') return true;
      if (error instanceof SyntaxError) return false;
      throw error;
    }
    if (!Number.isSafeInteger(owner?.pid) || owner.pid <= 0 || typeof owner.at !== 'string') return false;
    try { process.kill(owner.pid, 0); return false; }
    catch (error) { if (error.code !== 'ESRCH') return false; }
    // A previously live owner could have released its lock just before exiting.
    // Check that the original file and ownership data are still present.
    try {
      const current = fs.lstatSync(file);
      const currentOwner = readJSON(file);
      if (current.dev !== stat.dev || current.ino !== stat.ino || currentOwner?.pid !== owner.pid || currentOwner.at !== owner.at) return false;
    } catch (error) {
      if (error.code === 'ENOENT') return true;
      if (error instanceof SyntaxError) return false;
      throw error;
    }
    fs.unlinkSync(file);
    return true;
  } finally {
    fs.closeSync(fd);
    fs.unlinkSync(recovery);
  }
}

export function lock(directory, operation) {
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  const file = path.join(directory, '.lock');
  let fd;
  const deadline = Date.now() + 2000;
  let recoveryAttempted = false;
  while (fd === undefined) {
    try { fd = fs.openSync(file, 'wx', 0o600); }
    catch (e) {
      // Windows can report EPERM while a competing process's deleted lock is
      // still pending closure. Retry that transient race within the same bound;
      // preserve the OS error if access remains denied.
      const pendingDelete = process.platform === 'win32' && e.code === 'EPERM';
      if (e.code !== 'EEXIST' && !pendingDelete) throw e;
      if (Date.now() >= deadline) {
        if (pendingDelete) throw e;
        if (!recoveryAttempted) {
          recoveryAttempted = true;
          if (reclaimDeadLock(file)) continue;
        }
        throw new Error(`Operation already running or interrupted: ${file}. Verify no process is using it before removing the lock.`);
      }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10);
    }
  }
  try { fs.writeFileSync(fd, JSON.stringify({ pid: process.pid, at: now() })); return operation(); }
  finally { fs.closeSync(fd); fs.unlinkSync(file); }
}

export function loadPolicy(root) {
  const policy = readJSON(path.join(root, 'harness.config.json'));
  if (policy.schemaVersion !== 1 || policy.defaultModel !== 'inherit') throw new Error('Unsupported policy schema or default model');
  if (policy.defaultDelegation !== undefined && !['manual', 'read-only', 'automatic'].includes(policy.defaultDelegation)) throw new Error('Invalid default delegation profile');
  for (const key of ['maxCheckSeconds', 'maxEventsPerSession', 'retentionDays']) {
    if (!Number.isSafeInteger(policy[key]) || policy[key] < 1) throw new Error(`Invalid policy: ${key}`);
  }
  if (policy.storage !== undefined) {
    const roots = policy.storage?.writeRoots;
    if (!roots || typeof roots !== 'object' || Array.isArray(roots) || Object.keys(policy.storage).some(key => key !== 'writeRoots') || Object.keys(roots).some(key => !['memory', 'temporary'].includes(key))) throw new Error('Invalid storage write roots');
    for (const list of Object.values(roots)) {
      if (!Array.isArray(list) || list.some(root => typeof root !== 'string' || !path.isAbsolute(root) || path.resolve(root) === path.parse(path.resolve(root)).root)) throw new Error('Storage write roots must be absolute non-root directories');
    }
  }
  for (const key of ['deny', 'ask']) {
    if (!Array.isArray(policy.permissions?.[key]) || policy.permissions[key].some(x => typeof x !== 'string')) throw new Error(`Invalid permission list: ${key}`);
  }
  return policy;
}

export function assets(root) {
  const files = ['CLAUDE.md', 'package.json', 'harness.config.json', '.claude-plugin/plugin.json', '.claude-plugin/marketplace.json'];
  const inspect = relative => {
    let file = path.resolve(root);
    let stat;
    // Check ancestors too: a regular file beneath a directory junction can
    // otherwise escape the release root without itself being a symlink.
    for (const part of relative.split('/')) {
      file = path.join(file, part);
      stat = fs.lstatSync(file);
      if (stat.isSymbolicLink()) throw new Error(`Release assets cannot be symlinks: ${relative}`);
    }
    if (!inside(root, file)) throw new Error(`Release asset escaped source root: ${relative}`);
    return stat;
  };
  for (const file of files) {
    if (!inspect(file).isFile()) throw new Error(`Release asset must be a regular file: ${file}`);
  }
  for (const dir of ['lib', 'tools', 'hooks', 'agents', 'skills', 'benchmarks', '.claude/rules', '.claude/departments']) {
    if (!exists(path.join(root, dir))) continue;
    const walk = current => {
      if (!inspect(current).isDirectory()) throw new Error(`Release asset must be a directory: ${current}`);
      for (const entry of fs.readdirSync(path.join(root, current), { withFileTypes: true })) {
        if (entry.name === 'synced') continue;
        const relative = `${current}/${entry.name}`;
        const stat = inspect(relative);
        if (stat.isDirectory()) walk(relative);
        else if (stat.isFile()) files.push(relative);
        else throw new Error(`Release asset must be a regular file or directory: ${relative}`);
      }
    };
    walk(dir);
  }
  return files.sort();
}

export function route(prompt) {
  prompt = prompt.replace(/\/engineering:/g, '/');
  const names = [...WORKFLOWS, ...Object.keys(WORKFLOW_ALIASES)].join('|');
  const explicit = prompt.match(new RegExp(`(?:^|\\s)/(${names})(?=\\s|$)`));
  if (explicit) return { mode: resolveWorkflow(explicit[1]), reason: 'explicit command' };
  // Negated operations must not turn a read-only question into implementation.
  // This remains a conservative hint; interpreting the full request is the model's job.
  const positive = prompt.replace(/\b(?:do not|don't|never|without)\b[^.!?\n;]*/gi, '');
  const drafting = /\b(write|draft|prepare|generate|create|update|give|suggest|propose)\b/i.test(positive);
  const explanation = /\b(?:just|only)\s+explain\b|^(?:please\s+)?(?:what (?:is|are)|how (?:does|do)|explain)\b/i.test(positive.trim());
  const buildingWorkflow = /\b(create|add|implement|build|extend|configure)\b[^.!?\n]*\b(skill|agent|workflow|writer|generator)\b/i.test(positive);
  if (!explanation && /\b(?:improve|refine|evaluate|revise|optimize)\b[^.!?\n]*\b(?:skills?|agent definitions?|harness workflows?)\b/i.test(positive)) return { mode: 'improve-skill', reason: 'evaluate or improve reusable harness capabilities' };
  if (!explanation && /\b(?:security (?:review|audit)|(?:review|audit|assess)\b[^.!?\n]*\bsecurity|threat model(?:ling|ing)?)\b/i.test(positive) && !/\b(?:fix|implement|repair)\b/i.test(positive)) return { mode: 'review-security', reason: 'explicit security review' };
  if (!explanation && /\b(?:review|audit|assess)\b[^.!?\n]*\b(?:error handling|silent failures?|idempotency|retry behavior|reliability)\b/i.test(positive) && !/\b(?:fix|implement|repair)\b/i.test(positive)) return { mode: 'review-reliability', reason: 'explicit reliability review' };
  if (!explanation && /\b(?:profile|benchmark|analyze|investigate|measure)\b[^.!?\n]*\b(?:performance|latency|throughput|memory growth|bottleneck)\b/i.test(positive) && !/\b(?:fix|implement|repair)\b/i.test(positive)) return { mode: 'analyze-performance', reason: 'performance investigation' };
  if (!explanation && /\b(?:design|evaluate|compare)\b[^.!?\n]*\b(?:architecture|architectural|module boundaries|data migration)\b/i.test(positive) && !/\b(?:implement|build|fix)\b/i.test(positive)) return { mode: 'design-architecture', reason: 'architecture design assessment' };
  if (!explanation && /\b(?:trace|map|explore)\b[^.!?\n]*\b(?:codebase|execution flow|call chain|data flow|repository|entry points)\b/i.test(positive) && !/\b(?:fix|implement|repair|build)\b/i.test(positive)) return { mode: 'explore-code', reason: 'repository flow and impact discovery' };
  if (!explanation && /\b(?:write|add|create|implement)\b[^.!?\n]*\b(?:automated|unit|integration|regression|acceptance) tests?\b/i.test(positive) && !/\b(?:manual|ticket|fix|feature)\b/i.test(positive)) return { mode: 'test-development', reason: 'automated test development' };
  if (explanation && !/\b(?:and|then|also)\s+(?:fix|implement|apply|build|create|change|resume)\b/i.test(positive)) return { mode: 'conversation', reason: 'explanation without an accompanying action request' };
  if (!buildingWorkflow && !explanation) {
    if (/\b(?:resume|continue|recover)\b[^.!?\n]*\b(?:saved|interrupted|checkpoint|unfinished)\b/i.test(positive)) return { mode: 'resume-task', reason: 'recover saved or interrupted work' };
    if (/\b(?:plan|design)\b/i.test(positive) && /\b(?:task|change|feature|implementation|migration|refactor)\b/i.test(positive) && !/\b(?:implement|apply|fix|build)\b/i.test(positive)) return { mode: 'plan-task', reason: 'planning without implementation request' };
    if (/\b(?:verify|validate|test)\b[^.!?\n]*\b(?:change|patch|implementation|feature)\b/i.test(positive) && !/\b(?:implement|apply|fix|build|create)\b/i.test(positive)) return { mode: 'verify-change', reason: 'verification without implementation request' };
  }
  if (!buildingWorkflow && !explanation && /\b(?:review|audit)\b/i.test(positive) && /\b(?:code|diff|staged changes|implementation|pull request|patch|harness|repository|architecture)\b/i.test(positive) && !/\b(?:fix|implement|apply|repair)\b/i.test(positive)) return { mode: 'review-code', reason: 'bounded code or change review request' };
  const namingTarget = /\b(?:variable|function|method|parameter|identifier|symbol)\s+names?\b|\bnaming\s+(?:standards?|conventions?|patterns?)\b|\b(?:better|clearer|legacy)\s+names?\b/i.test(positive);
  const applyingNames = /\b(apply|rename|implement|refactor|change)\b/i.test(positive);
  if (!buildingWorkflow && !applyingNames && !explanation && namingTarget && /\b(recommend|suggest|review|study|infer|assess|check)\b/i.test(positive)) return { mode: 'apply-conventions', reason: 'naming recommendations grounded in legacy repository evidence' };
  if (!buildingWorkflow && !explanation && /\bcommit\s+(?:messages?|strategy|plan)\b/i.test(positive) && (drafting || /\bstaged\b/i.test(positive) || /^commit\s+message\b/i.test(positive.trim()))) return { mode: 'write-commit', reason: 'staged commit message or commit strategy drafting request' };
  if (!buildingWorkflow && !explanation && drafting && /\b(?:manual\s+(?:qa|test)|qa\s+(?:test\s+)?cases?|test\s+cases?[^.!?\n]*\bticket)\b/i.test(positive)) return { mode: 'verify-change', reason: 'manual QA cases or ticket-ready QA drafting request' };
  const diagnostic = /\b(diagnose|diagnosis|debug|root cause|investigate)\b|\bwhy\b[^.!?\n]*\b(?:fail(?:s|ed|ing)?|broken|error)\b/i.test(positive);
  const diagnosisOnly = /\b(?:diagnosis|diagnose|investigation)\s+only\b/i.test(prompt);
  const actionable = /\b(fix|implement|build|create|change|remove|refactor|resolve|repair|clean up|add|update|finish|resume|apply|rename)\b/i.test(positive) || /\bcontinue\b.*\b(?:task|work|checkpoint)\b/i.test(positive);
  if (diagnostic && (diagnosisOnly || !actionable)) return { mode: 'diagnose-issue', reason: 'diagnosis without authorized implementation' };
  if (/\b(?:just|only)\s+explain\b/i.test(positive)) return { mode: 'conversation', reason: 'explanation explicitly requested without action' };
  if (actionable) {
    if (/\b(urgent|quickly|timeboxed|time.boxed)\b/i.test(positive)) return { mode: 'implement-feature', reason: 'time constrained delivery' };
    return { mode: 'implement-feature', reason: 'implementation request, including any investigation phase' };
  }
  if (/\b(compare|tradeoffs?|explore|research|feasibility|prototype)\b/i.test(positive)) return { mode: 'research-task', reason: 'exploration without implementation request' };
  return { mode: 'conversation', reason: 'no clear implementation request; answer or clarify using the full context' };
}

// A prompt is only a hint: the main session has the conversation and code context.
export function executionDepth(prompt, routing = route(prompt)) {
  if (routing.reason === 'explicit command') return 'standard';
  if (/\b(?:deeply|thoroughly|comprehensive|end.to.end|security audit|migration|cross.repo)\b/i.test(prompt)) return 'deep';
  if (/\b(?:just|only)\s+(?:implement|apply|change|rename|replace|fix)\b|\b(?:no agents|without delegation|skip orchestration)\b/i.test(prompt)) return 'direct';
  if (routing.mode === 'conversation') return 'contextual';
  return 'standard';
}
