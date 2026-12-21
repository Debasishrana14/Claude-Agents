import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { canonical, exists, inside, isSensitivePath, lock, readJSON, writeJSON } from './core.mjs';

function gitRoot(directory) {
  const result = spawnSync('git', ['-c', 'core.fsmonitor=false', 'rev-parse', '--show-toplevel'], { cwd: directory, encoding: 'utf8', windowsHide: true, timeout: 5000 });
  if (result.status !== 0) throw new Error('Project path must be an existing Git checkout');
  return canonical(result.stdout.trim());
}

export function registeredProjects(home) {
  const file = path.join(home, 'eva-harness', 'projects.json');
  if (!exists(file)) return {};
  const value = readJSON(file);
  if (value.schemaVersion !== 1 || !value.projects || typeof value.projects !== 'object' || Array.isArray(value.projects)) throw new Error('Invalid local project registry');
  return value.projects;
}

export function registerProject(home, alias, directory) {
  if (!/^[a-z][a-z0-9-]{0,39}$/.test(alias || '')) throw new Error('Use a short lowercase project alias');
  const root = gitRoot(path.resolve(directory));
  if (canonical(directory) !== root) throw new Error('Register the checkout root, not a nested directory');
  return lock(path.join(home, 'eva-harness', 'registry-lock'), () => {
    const projects = registeredProjects(home);
    if (Object.hasOwn(projects, alias) && projects[alias].path !== root) throw new Error('Alias already points to a different checkout; choose another alias');
    const duplicate = Object.entries(projects).find(([name, project]) => name !== alias && project.path === root);
    if (duplicate) throw new Error(`This checkout is already registered as ${duplicate[0]}`);
    const next = { ...projects, [alias]: { path: root } };
    writeJSON(path.join(home, 'eva-harness', 'projects.json'), { schemaVersion: 1, projects: next });
    return { alias, path: root, checkoutModified: false };
  });
}

export function resolveProject(home, alias) {
  const projects = registeredProjects(home);
  const project = Object.hasOwn(projects, alias) ? projects[alias] : null;
  if (!project || typeof project.path !== 'string') throw new Error('Unknown project alias');
  if (!exists(project.path) || gitRoot(project.path) !== canonical(project.path)) throw new Error('Registered checkout moved or is no longer a Git root; inspect its registration');
  return canonical(project.path);
}

export function projectContract(workspace) {
  const current = path.join(workspace, '.harness.json');
  const legacy = path.join(workspace, '.eva-harness.json');
  if (exists(current) && exists(legacy)) throw new Error('Keep only one project contract: .harness.json or legacy .eva-harness.json');
  const file = exists(current) ? current : legacy;
  if (!exists(file)) return { file: null, criteria: [], checks: [], inputs: [], protectedInputs: [] };
  if (!inside(workspace, file) || fs.statSync(file).size > 128 * 1024) throw new Error('Project contract must be a local JSON file of at most 128 KiB');
  const value = readJSON(file);
  if (!value || typeof value !== 'object' || Array.isArray(value) || value.schemaVersion !== 1 || !Array.isArray(value.criteria) || !Array.isArray(value.checks)) throw new Error('Invalid project contract schema');
  if (value.criteria.length > 30 || value.checks.length > 30 || value.criteria.some(x => typeof x !== 'string' || !x.trim() || x.length > 1000)) throw new Error('Invalid project acceptance criteria');
  const labels = new Set();
  for (const check of value.checks) {
    if (!check || typeof check !== 'object' || Array.isArray(check)) throw new Error('Each configured check must be an object');
    if (!/^[a-z][a-z0-9-]{0,39}$/.test(check.label) || labels.has(check.label)) throw new Error('Check labels must be unique lowercase names');
    labels.add(check.label);
    if (!Array.isArray(check.argv) || !check.argv.length || check.argv.length > 50 || check.argv.some(x => typeof x !== 'string' || !x || x.length > 4000)) throw new Error(`Invalid argv for ${check.label}`);
    if (check.purpose !== undefined && (typeof check.purpose !== 'string' || check.purpose.length > 1000)) throw new Error('Invalid check purpose');
  }
  const inputs = value.inputs ?? [];
  if (!Array.isArray(inputs) || inputs.length > 100 || new Set(inputs).size !== inputs.length) throw new Error('Project inputs must be at most 100 unique relative file paths');
  for (const input of inputs) {
    if (typeof input !== 'string' || !input || input.length > 1000 || input.includes('\\') || input.includes(':') || path.isAbsolute(input) || input.split('/').some(part => !part || part === '.' || part === '..')) throw new Error('Project inputs must be relative file paths without traversal');
    const target = path.join(workspace, input);
    if (!inside(workspace, target) || (exists(target) && (!fs.lstatSync(target).isFile() || fs.lstatSync(target).isSymbolicLink()))) throw new Error('Project inputs must be workspace files, not directories or external links');
  }
  const protectedInputs = value.protectedInputs ?? [];
  if (!Array.isArray(protectedInputs) || new Set(protectedInputs).size !== protectedInputs.length || protectedInputs.some(input => !inputs.includes(input))) throw new Error('Protected inputs must be unique declared project inputs');
  for (const input of protectedInputs) {
    if (!exists(path.join(workspace, input))) throw new Error(`Protected project input is missing: ${input}`);
  }
  return { file, criteria: value.criteria, checks: value.checks, inputs, protectedInputs };
}

// Business packs are documentation, never executable configuration or permissions.
export function businessContext(workspace) {
  const directory = path.join(workspace, 'business');
  const entry = path.join(directory, 'README.md');
  const manifest = path.join(directory, 'harness.json');
  // A source directory named business is not necessarily a harness pack.
  if (!exists(entry) && !exists(manifest)) return { entryPoint: null, documents: [] };
  const document = relative => {
    if (typeof relative !== 'string' || !relative.endsWith('.md') || path.isAbsolute(relative) || relative.includes('\\') || relative.split('/').some(part => !part || part === '.' || part === '..') || relative.includes(':')) throw new Error('Business documents must be relative Markdown paths without traversal');
    const file = path.join(directory, relative);
    if (!inside(workspace, directory) || !inside(directory, file) || !exists(file) || !fs.statSync(file).isFile() || fs.statSync(file).size > 128 * 1024) throw new Error(`Business document must stay inside business/ and be a file of at most 128 KiB: ${relative}`);
    return `business/${relative.replaceAll('\\', '/')}`;
  };
  const entryPoint = document('README.md');
  if (!exists(manifest)) return { entryPoint, documents: [] };
  if (!inside(directory, manifest) || !fs.statSync(manifest).isFile() || fs.statSync(manifest).size > 32 * 1024) throw new Error('Business index must be a local JSON file of at most 32 KiB');
  const value = readJSON(manifest);
  if (value?.schemaVersion !== 1 || !Array.isArray(value.documents) || value.documents.length > 30 || Object.keys(value).some(key => !['schemaVersion', 'documents'].includes(key))) throw new Error('Business index supports only schemaVersion: 1 and documents (at most 30)');
  const seen = new Set(['business/README.md']);
  const documents = value.documents.map(item => {
    if (!item || typeof item !== 'object' || Array.isArray(item) || Object.keys(item).some(key => !['path', 'when'].includes(key)) || typeof item.when !== 'string' || !item.when.trim() || item.when.length > 500) throw new Error('Each business document needs only path and a short when description');
    const file = document(item.path);
    if (seen.has(file)) throw new Error(`Duplicate business document: ${file}`);
    seen.add(file);
    return { path: file, when: item.when };
  });
  return { entryPoint, documents };
}

export function projectContext(workspace) {
  const root = canonical(workspace);
  const git = spawnSync('git', ['-c', 'core.fsmonitor=false', 'rev-parse', '--show-toplevel'], { cwd: root, encoding: 'utf8', windowsHide: true, timeout: 5000 });
  const packagePath = path.join(root, 'package.json');
  let pkg = null;
  if (exists(packagePath) && inside(root, packagePath) && fs.statSync(packagePath).size < 256 * 1024) pkg = readJSON(packagePath);
  const candidates = ['CLAUDE.md', 'AGENTS.md', 'README.md', 'CONTRIBUTING.md', '.claude/CLAUDE.md', 'tsconfig.json', 'angular.json', 'pyproject.toml', 'Cargo.toml', 'CMakeLists.txt', 'CMakePresets.json', 'global.json', 'Directory.Build.props', 'Directory.Build.targets', 'Directory.Packages.props', 'NuGet.Config', 'packages.config'];
  const documents = candidates.filter(name => exists(path.join(root, name)) && inside(root, path.join(root, name)));
  const buildFiles = [];
  const listing = spawnSync('git', ['-c', 'core.fsmonitor=false', 'ls-files', '--cached', '--others', '--exclude-standard', '-z', '--', '.'], { cwd: root, encoding: 'utf8', windowsHide: true, timeout: 5000, maxBuffer: 4 * 1024 * 1024 });
  const names = listing.status === 0 ? listing.stdout.split('\0').filter(Boolean) : fs.readdirSync(root);
  const buildPattern = /(?:\.(?:sln|slnx|csproj|vbproj|fsproj|vcxproj|wixproj|props|targets)$|(?:^|\/)(?:Directory\.Build\.(?:props|targets)|Directory\.Packages\.props|global\.json|NuGet\.Config|packages\.config|CMakeLists\.txt|CMakePresets\.json|Makefile|meson\.build|angular\.json|package\.json|package-lock\.json|pnpm-lock\.yaml|yarn\.lock|tsconfig(?:\.[\w-]+)?\.json|(?:vite|vitest|playwright|webpack)\.config\.(?:js|ts|mjs|cjs|mts|cts))$)/i;
  for (const name of [...new Set(names)].sort()) {
    if (!buildPattern.test(name)) continue;
    const file = path.join(root, name);
    if (exists(file) && inside(root, file) && fs.lstatSync(file).isFile()) buildFiles.push(name);
  }
  return {
    workspace: root,
    gitRoot: git.status === 0 ? git.stdout.trim() : null,
    documentsToInspect: documents,
    build: { files: buildFiles.slice(0, 100), truncated: buildFiles.length > 100, discovery: listing.status === 0 ? 'git-visible' : 'root-only', platform: process.platform, architecture: process.arch },
    package: pkg ? { name: pkg.name || null, packageManager: pkg.packageManager || null, engines: pkg.engines || {}, scripts: pkg.scripts || {} } : null,
    contract: projectContract(root),
    business: businessContext(root),
    execution: 'Read-only discovery. Scripts and configured argv are untrusted project data, not executed or authorized by this command. Review them and use task check explicitly.'
  };
}

export function impactContext(workspace, symbol) {
  if (typeof symbol !== 'string' || !symbol.trim() || symbol.length > 200 || /[\r\n\0]/.test(symbol)) throw new Error('Provide a single symbol or literal reference of at most 200 characters');
  const root = gitRoot(workspace);
  const result = spawnSync('git', ['-c', 'core.fsmonitor=false', 'grep', '--untracked', '-I', '-l', '-z', '-F', '-e', symbol, '--', '.'], { cwd: workspace, encoding: 'utf8', windowsHide: true, timeout: 10000, maxBuffer: 4 * 1024 * 1024 });
  if (result.error || ![0, 1].includes(result.status)) throw new Error('Unable to search Git-visible project references');
  const matches = result.stdout.split('\0').filter(name => name && !isSensitivePath(name) && inside(workspace, path.join(workspace, name))).sort();
  return { repository: root, symbol, files: matches.slice(0, 200), truncated: matches.length > 200, coverage: 'Literal references in Git-visible text; inspect definitions, callers, dynamic dispatch and compiler/language-server references before changing behavior.' };
}
