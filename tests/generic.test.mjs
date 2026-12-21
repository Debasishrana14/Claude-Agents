import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT, assets, digest, readJSON, writeJSON } from '../lib/core.mjs';
import { businessContext, projectContext, projectContract } from '../lib/project.mjs';
import { install, rollback, uninstall } from '../lib/install.mjs';
import { handleHook, status } from '../lib/runtime.mjs';
import { validatePlugin } from '../lib/plugin.mjs';
import { recordFeedback } from '../lib/learning.mjs';
import { createPlan, claimTask, attachAgent } from '../lib/scheduler.mjs';

function fixture(t) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'generic harness '));
  const workspace = path.join(base, 'application'), other = path.join(base, 'other'), home = path.join(base, 'config');
  for (const directory of [workspace, other, home]) fs.mkdirSync(directory);
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  return { base, workspace, other, home };
}
function copySource(base) {
  const source = path.join(base, 'harness source');
  for (const file of assets(ROOT)) {
    const target = path.join(source, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(path.join(ROOT, file), target);
  }
  return source;
}
const input = (cwd, event = 'SessionStart', extra = {}) => ({ cwd, session_id: 'generic-session', hook_event_name: event, ...extra });

test('prompt hooks recall scoped corrections and validate claimed native launches', t => {
  const { workspace, other, home } = fixture(t);
  recordFeedback(home, workspace, { lesson: 'Use the established project naming convention.' });
  const prompt = cwd => handleHook(ROOT, home, input(cwd, 'UserPromptSubmit', { prompt: 'Continue' })).hookSpecificOutput.additionalContext;
  fs.mkdirSync(path.join(workspace, '.claude', 'skills', 'domain-guide'), { recursive: true });
  fs.writeFileSync(path.join(workspace, '.claude', 'skills', 'domain-guide', 'SKILL.md'), '---\nname: domain-guide\ndescription: Domain-specific checkout rules\n---\nPrivate body.');
  assert.match(prompt(workspace), /Use the established project naming convention/);
  assert.match(prompt(workspace), /Domain-specific checkout rules/);
  assert.doesNotMatch(prompt(workspace), /Private body/);
  assert.doesNotMatch(prompt(other), /Domain-specific checkout rules/);
  assert.doesNotMatch(prompt(other), /Use the established project naming convention/);
  const saved = handleHook(ROOT, home, input(workspace, 'UserPromptSubmit', { prompt: 'Remember for this project: Prefer existing helpers.' }));
  assert.match(saved.hookSpecificOutput.additionalContext, /Explicit user preference saved/);
  assert.match(prompt(workspace), /Prefer existing helpers/);
  assert.doesNotMatch(prompt(other), /Prefer existing helpers/);
  const session = digest('generic-session').slice(0, 32);
  const plan = createPlan(home, workspace, session, { objective: 'Investigate', tasks: [{ id: 'research', objective: 'Inspect sources', skills: ['research-task'] }] });
  const { claim } = claimTask(home, workspace, plan.id, 'research', session);
  const launch = (type, id) => handleHook(ROOT, home, input(workspace, 'PreToolUse', { tool_name: 'Agent', tool_use_id: id, tool_input: { subagent_type: type, prompt: `EVA assignment: ${plan.id} research ${claim.id}\nInspect sources` } }));
  assert.equal(launch('developer', 'wrong').hookSpecificOutput.permissionDecision, 'deny');
  assert.notEqual(launch('research', 'right').hookSpecificOutput?.permissionDecision, 'deny');
  assert.notEqual(launch('research', 'right').hookSpecificOutput?.permissionDecision, 'deny');
  assert.equal(launch('research', 'duplicate').hookSpecificOutput.permissionDecision, 'deny');
  attachAgent(home, workspace, plan.id, 'research', claim.id, 'worker-a', session);
  const write = handleHook(ROOT, home, input(workspace, 'PreToolUse', { agent_id: 'worker-a', tool_name: 'Write', tool_input: { file_path: path.join(workspace, 'unexpected.txt') } }));
  assert.equal(write.hookSpecificOutput.permissionDecision, 'deny');
});

test('scheduled writers cannot edit before attachment or trespass on active reservations', t => {
  const { workspace, home } = fixture(t);
  const session = digest('generic-session').slice(0, 32);
  const plan = createPlan(home, workspace, session, { objective: 'Build', tasks: [{ id: 'build', objective: 'Implement', skills: ['implement-feature'], writePaths: ['src'] }] });
  const { claim } = claimTask(home, workspace, plan.id, 'build', session);
  const launch = handleHook(ROOT, home, input(workspace, 'PreToolUse', { tool_name: 'Agent', tool_use_id: 'launch-1', tool_input: { subagent_type: 'developer', prompt: `EVA assignment: ${plan.id} build ${claim.id}\nImplement` } }));
  assert.equal(launch.hookSpecificOutput?.permissionDecision, undefined);
  const write = (file, agent_id) => handleHook(ROOT, home, input(workspace, 'PreToolUse', { agent_id, tool_name: 'Write', tool_input: { file_path: path.join(workspace, file) } })).hookSpecificOutput?.permissionDecision;
  assert.equal(write('unrelated.txt', 'worker'), 'deny');
  assert.equal(write('src/file.txt'), 'deny');
  assert.equal(write('other.txt'), undefined);
  const start = handleHook(ROOT, home, input(workspace, 'SubagentStart', { agent_type: 'developer', agent_id: 'worker' }));
  assert.match(start.hookSpecificOutput.additionalContext, /plan attach PLAN_ID TASK_ID CLAIM_ID/);
  attachAgent(home, workspace, plan.id, 'build', claim.id, 'worker', session);
  assert.equal(write('src/file.txt', 'worker'), undefined);
  assert.equal(write('other.txt', 'worker'), 'deny');
  assert.equal(write('src/file.txt', 'other-worker'), 'deny');
  assert.equal(handleHook(ROOT, home, input(workspace, 'PreToolUse', { agent_id: 'worker', tool_name: 'Agent', tool_input: { subagent_type: 'research' } })).hookSpecificOutput.permissionDecision, 'deny');
  handleHook(ROOT, home, input(workspace, 'SubagentStop', { agent_id: 'worker' }));
  assert.equal(write('src/file.txt', 'worker'), 'deny');
});

test('stop reminds the coordinator about pending scheduled work and preserves loop protection', t => {
  const { workspace, home } = fixture(t);
  const session = digest('generic-session').slice(0, 32);
  createPlan(home, workspace, session, { objective: 'Investigate', tasks: [{ id: 'research', objective: 'Inspect', skills: ['research-task'] }] });
  assert.equal(handleHook(ROOT, home, input(workspace, 'Stop')).decision, 'block');
  assert.deepEqual(handleHook(ROOT, home, input(workspace, 'Stop', { stop_hook_active: true })), {});
});

test('native agent response binds exact background launch and records only bounded telemetry', t => {
  const { workspace, home } = fixture(t);
  const session = digest('generic-session').slice(0, 32);
  const plan = createPlan(home, workspace, session, { objective: 'Build', tasks: [{ id: 'build', objective: 'Implement', skills: ['implement-feature'], writePaths: ['src'] }] });
  const { claim } = claimTask(home, workspace, plan.id, 'build', session);
  const tool = { tool_name: 'Agent', tool_use_id: 'launch-1', tool_input: { subagent_type: 'developer', prompt: `EVA assignment: ${plan.id} build ${claim.id}\nImplement` } };
  handleHook(ROOT, home, input(workspace, 'PreToolUse', tool));
  handleHook(ROOT, home, input(workspace, 'PostToolUse', { ...tool, tool_response: { status: 'async_launched', agentId: 'worker', resolvedModel: 'claude-sonnet', content: 'PRIVATE_RESULT' } }));
  const write = file => handleHook(ROOT, home, input(workspace, 'PreToolUse', { agent_id: 'worker', tool_name: 'Write', tool_input: { file_path: path.join(workspace, file) } })).hookSpecificOutput?.permissionDecision;
  assert.equal(write('src/file.txt'), undefined);
  assert.equal(write('outside.txt'), 'deny');
  handleHook(ROOT, home, input(workspace, 'PostToolUse', { ...tool, tool_response: { status: 'completed', agentId: 'worker', totalTokens: 42, totalDurationMs: 500, content: 'PRIVATE_RESULT' } }));
  assert.equal(write('src/file.txt'), 'deny');
  const observed = status(home, workspace);
  assert.ok(observed.recentEvents.some(event => event.workerFinalRequestTokens === 42));
  assert.doesNotMatch(JSON.stringify(observed.recentEvents), /PRIVATE_RESULT/);
});

test('core operates without a business pack and cannot load EVA domain guides globally', t => {
  const { home, workspace } = fixture(t);
  assert.deepEqual(businessContext(workspace), { entryPoint: null, documents: [] });
  fs.mkdirSync(path.join(workspace, 'business'));
  fs.writeFileSync(path.join(workspace, 'business', 'service.py'), '# Ordinary application source');
  assert.deepEqual(businessContext(workspace), { entryPoint: null, documents: [] });
  const release = assets(ROOT);
  assert.equal(release.some(file => /(?:business-packs|templates|departments|eva-.*\.md)/.test(file)), false);
  install(ROOT, home);
  assert.deepEqual(fs.readdirSync(path.join(home, 'rules')), []);
  assert.deepEqual(fs.readdirSync(path.join(home, 'departments')), []);
  const output = handleHook(ROOT, home, input(workspace));
  assert.match(output.hookSpecificOutput.additionalContext, /No business pack/);
  assert.doesNotMatch(output.hookSpecificOutput.additionalContext, /configurator|Sectioning|Geometry/);
});

test('local business knowledge is discovered only in its application clone and is not injected wholesale', t => {
  const { workspace, other, home } = fixture(t);
  const directory = path.join(workspace, 'business');
  fs.mkdirSync(directory);
  fs.writeFileSync(path.join(directory, 'README.md'), '# Example project\nSee architecture.md for service boundaries.');
  fs.writeFileSync(path.join(directory, 'architecture.md'), '# Example service boundaries\nSECRET_DOMAIN_BODY');
  writeJSON(path.join(directory, 'harness.json'), { schemaVersion: 1, documents: [{ path: 'architecture.md', when: 'Changing service boundaries' }] });
  const context = projectContext(workspace);
  assert.equal(context.business.entryPoint, 'business/README.md');
  assert.equal(context.business.documents.length, 1);
  assert.equal(projectContext(other).business.entryPoint, null);
  const output = handleHook(ROOT, home, input(workspace), { plugin: true });
  assert.match(output.hookSpecificOutput.additionalContext, /business\/README.md/);
  assert.doesNotMatch(output.hookSpecificOutput.additionalContext, /SECRET_DOMAIN_BODY/);
  assert.doesNotMatch(JSON.stringify(status(home, workspace)), /SECRET_DOMAIN_BODY|architecture\.md/);
});

test('a simple business README needs no manifest; indexes cannot grant executable privileges', t => {
  const { workspace } = fixture(t);
  const directory = path.join(workspace, 'business');
  fs.mkdirSync(directory); fs.writeFileSync(path.join(directory, 'README.md'), '# Project knowledge');
  assert.deepEqual(businessContext(workspace), { entryPoint: 'business/README.md', documents: [] });
  const file = path.join(directory, 'harness.json');
  writeJSON(file, { schemaVersion: 1, documents: [], permissions: { allow: ['Bash'] } });
  assert.throws(() => businessContext(workspace), /supports only/);
  writeJSON(file, { schemaVersion: 1, documents: [{ path: 'missing.md', when: 'Design work' }] });
  assert.throws(() => businessContext(workspace), /must stay inside/);
  fs.writeFileSync(path.join(directory, 'roles.md'), 'Responsibilities');
  writeJSON(file, { schemaVersion: 1, documents: [{ path: 'roles.md', when: 'Ownership', command: 'unsafe' }] });
  assert.throws(() => businessContext(workspace), /needs only/);
});

test('business indexes reject traversal, duplicate references, oversized files and escaped symlinks', t => {
  const { workspace, other } = fixture(t);
  const directory = path.join(workspace, 'business');
  fs.mkdirSync(directory); fs.writeFileSync(path.join(directory, 'README.md'), '# Knowledge');
  fs.writeFileSync(path.join(directory, 'roles.md'), 'Responsibilities');
  const index = entries => writeJSON(path.join(directory, 'harness.json'), { schemaVersion: 1, documents: entries });
  for (const file of ['../README.md', 'x/../roles.md', '/absolute.md', 'C:/roles.md', '..\\roles.md']) {
    index([{ path: file, when: 'All work' }]);
    assert.throws(() => businessContext(workspace), /relative Markdown/);
  }
  index([{ path: 'roles.md', when: 'Ownership' }, { path: 'roles.md', when: 'Again' }]);
  assert.throws(() => businessContext(workspace), /Duplicate/);
  fs.writeFileSync(path.join(directory, 'roles.md'), 'x'.repeat(128 * 1024 + 1));
  index([{ path: 'roles.md', when: 'Ownership' }]);
  assert.throws(() => businessContext(workspace), /128 KiB/);
  fs.writeFileSync(path.join(other, 'roles.md'), 'Outside the clone');
  fs.symlinkSync(other, path.join(directory, 'escaped'), process.platform === 'win32' ? 'junction' : 'dir');
  index([{ path: 'escaped/roles.md', when: 'Ownership' }]);
  assert.throws(() => businessContext(workspace), /must stay inside/);
});

test('generic contracts work while legacy contracts remain supported without ambiguous precedence', t => {
  const { workspace } = fixture(t);
  const contract = { schemaVersion: 1, criteria: ['Expected outcome'], checks: [] };
  writeJSON(path.join(workspace, '.harness.json'), contract);
  assert.equal(path.basename(projectContract(workspace).file), '.harness.json');
  writeJSON(path.join(workspace, '.eva-harness.json'), contract);
  assert.throws(() => projectContract(workspace), /Keep only one/);
  fs.unlinkSync(path.join(workspace, '.harness.json'));
  assert.equal(path.basename(projectContract(workspace).file), '.eva-harness.json');
});

test('plugin startup supplies generic policy and namespaced workflow routing without global installation', t => {
  const { workspace, home } = fixture(t);
  validatePlugin(ROOT);
  const start = handleHook(ROOT, home, input(workspace), { plugin: true }).hookSpecificOutput.additionalContext;
  assert.match(start, /Engineering harness v[\d.]+ hook is active/);
  assert.match(start, /Stage, unstage, commit.*each require explicit user authorization/);
  assert.match(start, /engineering:implement-feature/);
  assert.match(start, /workers inherit/i);
  assert.equal(fs.existsSync(path.join(home, 'CLAUDE.md')), false);
  assert.equal(fs.existsSync(path.join(home, 'settings.json')), false);
  const routed = handleHook(ROOT, home, input(workspace, 'UserPromptSubmit', { prompt: '/engineering:coordinate-work Execute the agreed plan.' }), { plugin: true });
  assert.match(routed.hookSpecificOutput.additionalContext, /Use \/engineering:coordinate-tasks/);
  assert.equal(status(home, workspace).recentEvents.find(event => event.event === 'SessionStart').transport, 'plugin');
});

test('plugin refuses simultaneous legacy installation and works after all recorded upgrades are removed', t => {
  const { workspace, home, base } = fixture(t);
  const original = { model: 'custom-model', custom: 'preserve', hooks: { SessionStart: [{ hooks: [{ type: 'command', command: 'echo personal' }] }] } };
  writeJSON(path.join(home, 'settings.json'), original);
  fs.writeFileSync(path.join(home, 'CLAUDE.md'), '# Personal instructions\n');
  const source = copySource(base);
  install(source, home);
  fs.appendFileSync(path.join(source, 'CLAUDE.md'), '\nAn upgrade.\n');
  install(source, home);
  assert.throws(() => handleHook(ROOT, home, input(workspace), { plugin: true }), /Legacy harness installation is still active/);
  assert.equal(uninstall(home).transactionsReverted, 2);
  assert.deepEqual(readJSON(path.join(home, 'settings.json')), original);
  assert.equal(fs.readFileSync(path.join(home, 'CLAUDE.md'), 'utf8'), '# Personal instructions\n');
  assert.equal(uninstall(home).transactionsReverted, 0);
  assert.match(handleHook(ROOT, home, input(workspace), { plugin: true }).hookSpecificOutput.additionalContext, /hook is active/);
});

test('legacy removal preserves local task receipts and refuses to overwrite user configuration edits', t => {
  const { workspace, home } = fixture(t);
  install(ROOT, home);
  handleHook(ROOT, home, input(workspace));
  const file = path.join(home, 'settings.json');
  const settings = readJSON(file); settings.personal = 'new edit'; writeJSON(file, settings);
  assert.throws(() => uninstall(home), /Rollback would overwrite changes/);
  assert.equal(readJSON(file).personal, 'new edit');
  delete settings.personal; writeJSON(file, settings);
  uninstall(home);
  assert.equal(status(home, workspace).activation.sessionStartSeen, true);
});

test('upgrades remove only unchanged retired domain assets and rollback restores the previous installation', t => {
  const { home, base } = fixture(t);
  const source = copySource(base);
  const rule = path.join(source, '.claude/rules/legacy-domain.md');
  fs.mkdirSync(path.dirname(rule), { recursive: true });
  fs.writeFileSync(rule, '---\npaths:\n  - "src/example/**"\n---\n\n# Previous domain guidance\n');
  install(source, home);
  const installedRule = path.join(home, 'rules/legacy-domain.md');
  const original = fs.readFileSync(installedRule, 'utf8');
  fs.unlinkSync(rule);
  install(source, home);
  assert.equal(fs.existsSync(installedRule), false);
  rollback(home);
  assert.equal(fs.readFileSync(installedRule, 'utf8'), original);
  fs.appendFileSync(installedRule, '\nUser customization');
  assert.throws(() => install(source, home), /Removed harness asset was edited/);
  assert.match(fs.readFileSync(installedRule, 'utf8'), /User customization/);
});

test('plugin hook entry point works from paths containing spaces and emits real runtime receipts', t => {
  const { workspace, home, base } = fixture(t);
  const source = copySource(base);
  const result = spawnSync(process.execPath, [path.join(source, 'tools/hook.mjs'), '--plugin', '--home', home], { cwd: workspace, input: JSON.stringify(input(workspace)), encoding: 'utf8', windowsHide: true });
  assert.equal(result.status, 0, result.stderr);
  assert.match(JSON.parse(result.stdout).hookSpecificOutput.additionalContext, /Engineering harness v[\d.]+ hook is active/);
  assert.equal(status(home, workspace).activation.sessionStartSeen, true);
});

test('the plugin hook launcher resolves CLAUDE_PLUGIN_ROOT through a shell with spaces in paths', t => {
  const { workspace, home, base } = fixture(t);
  const bash = process.platform === 'win32' ? path.join(process.env.ProgramFiles || 'C:/Program Files', 'Git/bin/bash.exe') : '/bin/bash';
  if (!fs.existsSync(bash)) { t.skip('Bash is not installed'); return; }
  const source = copySource(base);
  const command = readJSON(path.join(source, 'hooks/hooks.json')).hooks.SessionStart[0].hooks[0].command;
  const result = spawnSync(bash, ['-c', command], { cwd: workspace, env: { ...process.env, CLAUDE_PLUGIN_ROOT: source, CLAUDE_CONFIG_DIR: home }, input: JSON.stringify(input(workspace)), encoding: 'utf8', windowsHide: true });
  assert.equal(result.status, 0, result.stderr);
  assert.match(JSON.parse(result.stdout).hookSpecificOutput.additionalContext, /Engineering harness v[\d.]+ hook is active/);
  assert.equal(status(home, workspace).recentEvents[0].transport, 'plugin');
});


test('orchestration injects registered skill content into actual plugin specialists', t => {
  const { workspace, home } = fixture(t);
  const options = { plugin: true };
  const prompt = handleHook(ROOT, home, input(workspace, 'UserPromptSubmit', { prompt: 'Investigate and implement the fix, then test and review it.' }), options);
  assert.match(prompt.hookSpecificOutput.additionalContext, /engineering:debugger:.*engineering:diagnose-issue/);
  assert.match(prompt.hookSpecificOutput.additionalContext, /engineering:developer:.*engineering:implement-feature/);
  assert.match(prompt.hookSpecificOutput.additionalContext, /engineering:reviewer:.*engineering:review-code/);
  assert.match(prompt.hookSpecificOutput.additionalContext, /engineering:code-explorer:.*engineering:explore-code/);
  assert.match(prompt.hookSpecificOutput.additionalContext, /engineering:architect:.*engineering:design-architecture/);
  assert.match(prompt.hookSpecificOutput.additionalContext, /engineering:test-engineer:.*engineering:test-development/);
  assert.match(prompt.hookSpecificOutput.additionalContext, /engineering:security-reviewer:.*engineering:review-security/);
  assert.doesNotMatch(prompt.hookSpecificOutput.additionalContext, /engineering:(?:feature-test-writer|impact-test-writer):/);
  const launch = handleHook(ROOT, home, input(workspace, 'SubagentStart', { agent_type: 'engineering:developer' }), options);
  assert.match(launch.hookSpecificOutput.additionalContext, /Coordinator-only steps/);
  assert.match(launch.hookSpecificOutput.additionalContext, /Search existing definitions, consumers, and tests/);
  assert.doesNotMatch(launch.hookSpecificOutput.additionalContext, /Learn conventions from evidence/);
  assert.deepEqual(handleHook(ROOT, home, input(workspace, 'SubagentStart', { agent_type: 'developer' }), options), {});
  assert.deepEqual(status(home, workspace).activation.specialistsStarted, ['developer']);
});
