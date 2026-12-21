import fs from 'node:fs';
import path from 'node:path';
import { inside, exists } from './core.mjs';

// Shared by prompt routing, worker startup and delegation authorization.
export const SPECIALISTS = Object.freeze({
  'code-explorer': { access: 'reader', skills: ['explore-code'], purpose: 'trace execution and data flow, map dependencies and locate extension points' },
  research: { access: 'reader', skills: ['research-task'], purpose: 'external evidence, dependency documentation, feasibility and alternatives' },
  architect: { access: 'reader', skills: ['design-architecture', 'plan-task'], purpose: 'evaluate designs, contracts, migrations and implementation boundaries' },
  debugger: { access: 'reader', executes: true, skills: ['diagnose-issue', 'analyze-performance'], purpose: 'reproduce failures, isolate root causes and measure bottlenecks' },
  developer: { access: 'writer', skills: ['implement-feature', 'apply-conventions'], purpose: 'bounded implementation and focused checks' },
  'test-engineer': { access: 'writer', skills: ['test-development', 'verify-change'], purpose: 'design, implement and execute acceptance and regression tests' },
  reviewer: { access: 'reader', skills: ['review-code', 'apply-conventions', 'review-reliability'], purpose: 'independent correctness, compatibility, error handling and maintainability review' },
  'security-reviewer': { access: 'reader', skills: ['review-security'], purpose: 'trace trust boundaries, authorization and exploitable security defects' }
});

const AGENT_ALIASES = Object.freeze({ 'feature-test-writer': 'test-engineer', 'impact-test-writer': 'test-engineer' });

export function specialistName(type) {
  const raw = typeof type === 'string' ? type.replace(/^engineering:/, '') : '';
  const name = AGENT_ALIASES[raw] || raw;
  return Object.hasOwn(SPECIALISTS, name) ? name : null;
}

export function orchestrationContext(prefix, profile) {
  const available = Object.entries(SPECIALISTS).map(([name, role]) => {
    const approval = profile === 'manual' || (profile === 'read-only' && (role.access === 'writer' || role.executes)) ? ' (approval required)' : '';
    return `${prefix}${name}: ${role.purpose}; skills ${role.skills.map(skill => prefix + skill).join(', ')}${approval}`;
  });
  return `Act as the orchestrator. Interpret the full conversation, identify independent deliverables and dependencies, and proactively assign specialists when their expertise, parallel work or independent review adds value. For substantial work load /${prefix}coordinate-tasks. Reassess after discovery and before completion. Use the native Agent tool with the exact specialist type; include objective, evidence, scope, writable paths, acceptance and relevant project skills. Keep trivial work direct. Available engineering specialists:\n${available.join('\n')}`;
}

export function discoverSkills(home, workspace, request) {
  const discovered = [];
  for (const [scope, root] of [['project', path.join(workspace, '.claude', 'skills')], ['user', path.join(home, 'skills')]]) {
    if (!exists(root) || !fs.statSync(root).isDirectory()) continue;
    for (const name of fs.readdirSync(root).sort()) {
      if (!/^[a-z0-9][a-z0-9-]{0,63}$/i.test(name) || discovered.length >= 40) continue;
      const file = path.join(root, name, 'SKILL.md');
      if (!exists(file) || !inside(scope === 'project' ? workspace : home, file)) continue;
      const stat = fs.statSync(file);
      if (!stat.isFile() || stat.size > 64 * 1024) continue;
      const source = fs.readFileSync(file, 'utf8').replaceAll('\r\n', '\n');
      const end = source.indexOf('\n---\n', 4);
      if (!source.startsWith('---\n') || end < 0) continue;
      const frontmatter = source.slice(4, end);
      if (/^disable-model-invocation:\s*true\s*$/m.test(frontmatter)) continue;
      const declared = frontmatter.match(/^name:\s*([a-z0-9-]+)\s*$/im)?.[1];
      const description = frontmatter.match(/^description:\s*(.+)$/m)?.[1];
      if (declared !== name || !description) continue;
      discovered.push({ scope, name, description: description.slice(0, 240) });
    }
  }
  const query = new Set(String(request || '').toLowerCase().match(/[a-z0-9_]{4,}/g) || []);
  const relevance = skill => [...new Set(`${skill.name} ${skill.description}`.toLowerCase().match(/[a-z0-9_]{4,}/g) || [])].filter(word => query.has(word)).length;
  discovered.sort((a, b) => relevance(b) - relevance(a) || Number(b.scope === 'project') - Number(a.scope === 'project'));
  const selected = [];
  let length = 2;
  for (const skill of discovered) {
    const size = JSON.stringify(skill).length + 1;
    if (length + size > 2400) continue;
    selected.push(skill);
    length += size;
  }
  return selected;
}

export function specialistContext(root, type, prefix) {
  const name = specialistName(type);
  if (!name || type !== prefix + name) return null;
  const role = SPECIALISTS[name];
  const skills = role.skills.slice(0, 1).map(skill => {
    const source = fs.readFileSync(path.join(root, 'skills', skill, 'SKILL.md'), 'utf8').replaceAll('\r\n', '\n');
    const body = source.slice(source.indexOf('\n---\n', 4) + 5).trim();
    return `## ${prefix}${skill}\n${body}`;
  });
  return `Assigned specialist ${prefix}${name}. Available engineering skills: ${role.skills.map(skill => '/' + prefix + skill).join(', ')}. The primary skill follows. Apply its technical guidance within your worker assignment; invoke secondary and project skills using Skill when relevant. Coordinator-only steps (delegation, approvals, task records, integration and final delivery) belong to the main session. Your tools, assigned scope and native permissions govern execution.\n\n${skills.join('\n\n')}`;
}

export function validateSpecialists(root) {
  for (const [name, role] of Object.entries(SPECIALISTS)) {
    if (!fs.existsSync(path.join(root, 'agents', `${name}.md`))) throw new Error(`Missing specialist: ${name}`);
    for (const skill of role.skills) {
      if (!fs.existsSync(path.join(root, 'skills', skill, 'SKILL.md'))) throw new Error(`Missing specialist skill: ${name}/${skill}`);
    }
  }
}
