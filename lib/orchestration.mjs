import fs from 'node:fs';
import path from 'node:path';

// Shared by prompt routing, worker startup and delegation authorization.
export const SPECIALISTS = Object.freeze({
  research: { access: 'reader', skills: ['research-task'], purpose: 'repository discovery, external evidence, feasibility and alternatives' },
  debugger: { access: 'reader', skills: ['diagnose-issue'], purpose: 'reproduction, root cause and competing hypotheses' },
  developer: { access: 'writer', skills: ['implement-feature', 'apply-conventions'], purpose: 'bounded implementation and focused checks' },
  'feature-test-writer': { access: 'writer', skills: ['verify-change'], purpose: 'acceptance tests for new behavior' },
  'impact-test-writer': { access: 'writer', skills: ['verify-change'], purpose: 'regression tests for affected consumers' },
  reviewer: { access: 'reader', skills: ['review-code', 'apply-conventions'], purpose: 'independent correctness, compatibility and maintainability review' }
});

export function specialistName(type) {
  const name = typeof type === 'string' ? type.replace(/^engineering:/, '') : '';
  return Object.hasOwn(SPECIALISTS, name) ? name : null;
}

export function orchestrationContext(prefix, profile) {
  const available = Object.entries(SPECIALISTS).map(([name, role]) => {
    const approval = profile === 'manual' || (profile === 'read-only' && role.access === 'writer') ? ' (approval required)' : '';
    return `${prefix}${name}: ${role.purpose}; skills ${role.skills.map(skill => prefix + skill).join(', ')}${approval}`;
  });
  return `Act as the orchestrator. Interpret the full conversation, identify independent deliverables and dependencies, and proactively assign specialists when their expertise, parallel work or independent review adds value. For substantial work load /${prefix}coordinate-tasks. Reassess after discovery and before completion. Use the native Agent tool with the exact specialist type; include objective, evidence, scope, writable paths, acceptance and relevant project skills. Keep trivial work direct. Available engineering specialists:\n${available.join('\n')}`;
}

export function specialistContext(root, type, prefix) {
  const name = specialistName(type);
  if (!name || type !== prefix + name) return null;
  const role = SPECIALISTS[name];
  const skills = role.skills.map(skill => {
    const source = fs.readFileSync(path.join(root, 'skills', skill, 'SKILL.md'), 'utf8').replaceAll('\r\n', '\n');
    const body = source.slice(source.indexOf('\n---\n', 4) + 5).trim();
    return `## ${prefix}${skill}\n${body}`;
  });
  return `Assigned specialist ${prefix}${name}. Relevant engineering skills: ${role.skills.map(skill => '/' + prefix + skill).join(', ')}. The relevant engineering skill content follows. Apply its technical guidance within your worker assignment; invoke additional relevant skills using Skill when needed. Coordinator-only steps (delegation, approvals, task records, integration and final delivery) belong to the main session. Your tools, assigned scope and native permissions govern execution. Read relevant project/domain skills announced by the parent.\n\n${skills.join('\n\n')}`;
}

export function validateSpecialists(root) {
  for (const [name, role] of Object.entries(SPECIALISTS)) {
    if (!fs.existsSync(path.join(root, 'agents', `${name}.md`))) throw new Error(`Missing specialist: ${name}`);
    for (const skill of role.skills) {
      if (!fs.existsSync(path.join(root, 'skills', skill, 'SKILL.md'))) throw new Error(`Missing specialist skill: ${name}/${skill}`);
    }
  }
}
