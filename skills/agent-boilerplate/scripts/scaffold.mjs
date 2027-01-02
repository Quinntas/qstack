#!/usr/bin/env node
// Looks at a repository, adds the engine and the files around it, and updates the engine later. It never overwrites a
// file somebody else wrote: what exists is kept and named, for the agent to merge by hand.
//
//   node scaffold.mjs inspect [dir]                                     read only
//   node scaffold.mjs install [dir] [--tier core|runnable|factory] [--no-ci]
//   node scaffold.mjs upgrade [dir] [--dry-run]
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ASSETS = join(dirname(fileURLToPath(import.meta.url)), '../assets');
const TIERS = ['core', 'runnable', 'factory'];
const text = (file) => readFileSync(file, 'utf8').replaceAll('\r\n', '\n');
const hash = (content) => createHash('sha256').update(content.replaceAll('\r\n', '\n')).digest('hex');
const fail = (message) => { console.error(message); process.exit(2); };

function git(dir, args) {
  try { return execFileSync('git', args, { cwd: dir, encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return null; }
}
const json = (file) => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return null; } };

export function inspect(dir) {
  const files = (git(dir, ['ls-files', '--cached', '--others', '--exclude-standard']) ?? '').split('\n').filter(Boolean);
  const has = (pattern) => files.filter((file) => pattern.test(file));
  const pkg = json(join(dir, 'package.json'));
  const packages = has(/(^|\/)package\.json$/).map((file) => json(join(dir, file))).filter(Boolean);
  const deps = new Set(packages.flatMap((item) => Object.keys({ ...item.dependencies, ...item.devDependencies })));
  const count = (pattern) => has(pattern).length;
  const languages = Object.fromEntries(Object.entries({
    typescript: count(/\.(ts|tsx|mts|cts)$/), javascript: count(/\.(js|jsx|mjs|cjs)$/), python: count(/\.py$/), csharp: count(/\.cs$/),
    go: count(/\.go$/), rust: count(/\.rs$/), nix: count(/\.nix$/),
  }).filter(([, number]) => number));
  const manager = existsSync(join(dir, 'bun.lock')) || existsSync(join(dir, 'bun.lockb')) ? 'bun' : existsSync(join(dir, 'pnpm-lock.yaml')) ? 'pnpm'
    : existsSync(join(dir, 'yarn.lock')) ? 'yarn' : pkg ? 'npm' : null;
  const remoteHead = git(dir, ['symbolic-ref', '--short', 'refs/remotes/origin/HEAD']);
  const branch = remoteHead?.replace(/^origin\//, '') ?? git(dir, ['branch', '--show-current']) ?? 'main';
  const pages = has(/\.(html|tsx|jsx|vue|svelte|astro|cshtml|razor)$/).filter((file) => !/(test|spec|stories|docs?\/)/.test(file));
  const server = ['express', 'fastify', 'hono', 'elysia', '@nestjs/core', 'koa'].filter((name) => deps.has(name));
  const existing = {
    instructions: has(/(^|\/)(AGENTS|CLAUDE)\.md$/), skills: has(/^\.(agents|claude)\/skills\/[^/]+\/SKILL\.md$/),
    workflows: has(/^\.github\/workflows\//), pullRequestTemplate: has(/pull_request_template\.md$/i),
    hooks: [...has(/^(\.husky\/|\.githooks\/|lefthook\.ya?ml|\.pre-commit-config\.ya?ml)/), ...(deps.has('simple-git-hooks') ? ['simple-git-hooks'] : [])],
    linters: has(/(^|\/)(eslint\.config\.\w+|\.eslintrc[\w.]*|\.oxlintrc\.json|biome\.jsonc?|ruff\.toml|\.editorconfig|Directory\.Build\.props)$/),
    devTools: has(/^(dev|dev\.ps1|justfile|Makefile|Taskfile\.ya?ml|tools\/|scripts\/)/).slice(0, 30), engine: existsSync(join(dir, 'scripts/agent/engine')),
  };
  return {
    name: pkg?.name?.split('/').pop() ?? basename(resolve(dir)), files: files.length, languages, manager,
    scripts: pkg?.scripts ?? {}, workspaces: packages.length > 1 ? packages.length : 0,
    branch, hasRemote: Boolean(git(dir, ['remote', 'get-url', 'origin'])), commits: Number(git(dir, ['rev-list', '--count', 'HEAD']) ?? 0),
    react: deps.has('react') || deps.has('preact'), playwright: deps.has('playwright') || deps.has('@playwright/test') || deps.has('playwright-core'),
    pages: pages.length, pageFolders: [...new Set(pages.map((file) => dirname(file)))].slice(0, 12), server,
    tests: count(/(\.(test|spec)\.\w+$|(^|\/)test_\w+\.py$|Tests?\.cs$|_test\.go$)/), existing,
    suggestedTier: pages.length || server.length || has(/(^|\/)(docker-compose\.ya?ml|Program\.cs|manage\.py)$/).length ? 'runnable' : 'core',
  };
}

const INSTALL = { bun: 'bun install --frozen-lockfile', pnpm: 'pnpm install --frozen-lockfile', yarn: 'yarn install --immutable', npm: 'npm ci' };

/** A first guess from the scripts of package.json. The agent checks each one and removes what does not apply. */
function guess(found, dir) {
  const run = found.manager === 'npm' ? 'npm run' : found.manager ? `${found.manager} run` : null;
  const steps = [];
  const code = '**/*.{js,jsx,ts,tsx,mjs,cjs,mts,cts,json}';
  for (const [id, names] of [['format', ['format:check', 'fmt:check', 'check:format']], ['lint', ['lint']], ['types', ['check-types', 'check:types', 'typecheck', 'type-check', 'types']], ['tests', ['test']], ['build', ['build']]]) {
    const script = names.find((name) => found.scripts[name] && !/no test specified/.test(found.scripts[name]));
    if (script) steps.push({ id, when: id === 'build' ? '**' : code, run: `${run} ${script}` });
  }
  if (found.languages.csharp) steps.push({ id: 'build', when: '**/*.{cs,csproj,props}', run: 'dotnet build --nologo -warnaserror' }, { id: 'tests', when: '**/*.{cs,csproj,props}', run: 'dotnet test --nologo' });
  if (found.languages.go) steps.push({ id: 'vet', when: '**/*.go', run: 'go vet ./...' }, { id: 'tests', when: '**/*.go', run: 'go test ./...' });
  if (found.languages.rust) steps.push({ id: 'lint', when: '**/*.rs', run: 'cargo clippy --all-targets -- -D warnings' }, { id: 'tests', when: '**/*.rs', run: 'cargo test' });
  const setup = [];
  const ci = [];
  const lock = { bun: 'bun.lock', pnpm: 'pnpm-lock.yaml', yarn: 'yarn.lock', npm: 'package-lock.json' }[found.manager];
  if (found.manager) {
    const install = existsSync(join(dir, lock)) ? INSTALL[found.manager] : `${found.manager} install`;
    setup.push(install);
    if (found.manager === 'bun') ci.push('      - uses: oven-sh/setup-bun@0c5077e51419868618aeaa5fe8019c62421857d6 # v2.2.0');
    if (['pnpm', 'yarn'].includes(found.manager)) ci.push('      - run: corepack enable');
    ci.push(`      - run: ${install}`);
  }
  if (found.languages.csharp) { setup.push('dotnet restore'); ci.push('      - run: dotnet restore'); }
  if (found.languages.python && !found.manager) ci.push('      # TODO(agent-boilerplate): install the Python packages, with pinned versions');
  const folders = ['src', 'app', 'lib', 'apps', 'packages', 'server', 'web', 'scripts', 'tools', 'mods'].filter((name) => existsSync(join(dir, name)));
  const rules = ['common', 'tests', 'workflows', ...(found.languages.typescript || found.languages.javascript ? ['typescript'] : []),
    ...(found.react ? ['react'] : []), ...(found.languages.python ? ['python'] : []), ...(found.languages.csharp ? ['csharp'] : [])];
  const visible = [...new Set(found.pageFolders.map((folder) => (folder === '.' ? '*.html' : `${folder.split('/').slice(0, 2).join('/')}/**`)))];
  return { steps, setup, ci: ci.join('\n'), sources: folders.length ? folders.map((name) => `${name}/**`) : ['**'], rules, visible };
}

/** A value as source code: on one line when it is short, else one entry on each. */
function show(value, indent = 2) {
  if (typeof value === 'string') return value.includes("'") ? JSON.stringify(value) : `'${value.replaceAll('\\', '\\\\')}'`;
  const inner = Array.isArray(value) ? value.map((item) => show(item, indent + 2)) : Object.entries(value).map(([key, item]) => `${key}: ${show(item, indent + 2)}`);
  const [open, close] = Array.isArray(value) ? '[]' : '{}';
  const line = Array.isArray(value) ? `${open}${inner.join(', ')}${close}` : `${open} ${inner.join(', ')} ${close}`;
  if (line.length < 100 && !(Array.isArray(value) && typeof value[0] === 'object')) return line;
  const pad = ' '.repeat(indent);
  return `${open}\n${inner.map((item) => `${pad}  ${item},\n`).join('')}${pad}${close}`;
}

const APP = `
  /** How to run it. Everything a service gets is here: it does not see your shell's credentials. */
  app: {
    env: {},
    /** Commands that run first, in order: containers, schema. {checkout} is a short name that only this folder has. */
    before: [],
    services: [
      // TODO(agent-boilerplate): {name: 'web', command: 'npm run dev -- --port {port:web}', ready: '/'}
    ],
    /** Commands that run once it answers, such as the made-up data. */
    after: [],
    /** True when the services pick up edits by themselves. If not, pictures of an app older than the code are refused. */
    reloads: false,
    /** Undoes what \`before\` started. */
    down: [],
    seed: {},
    pages: [
      // TODO(agent-boilerplate): {name: 'home', path: '/', what: 'the first screen', source: 'src/routes/index.tsx'}
    ],
    /** Every file that matches needs an entry in \`pages\` whose \`source\` it is, or a reason here. */
    // routeFiles: 'src/routes/**/*.tsx', routesWithoutPage: {},
  },
`;

const engineFiles = () => new Map([['scripts/agent.mjs', join(ASSETS, 'agent.mjs')],
  ...readdirSync(join(ASSETS, 'engine')).sort().map((file) => [`scripts/agent/engine/${file}`, join(ASSETS, 'engine', file)])]);
const MANIFEST = 'scripts/agent/engine/manifest.json';

function writeEngine(dir, entries) {
  const files = {};
  for (const [target, source] of entries) {
    mkdirSync(dirname(join(dir, target)), { recursive: true });
    writeFileSync(join(dir, target), text(source));
  }
  for (const [target, source] of engineFiles()) files[target] = hash(text(source));
  writeFileSync(join(dir, MANIFEST), `${JSON.stringify({ ...json(join(ASSETS, 'version.json')), files }, null, 2)}\n`);
}

export function install(dir, { tier, ci = true }) {
  const found = inspect(dir);
  if (found.existing.engine) fail('The engine is already here. Use `upgrade`.');
  const runnable = tier !== 'core';
  const plan = guess(found, dir);
  const added = [];
  const kept = [];
  const only = found.existing.instructions.includes('CLAUDE.md') && !found.existing.instructions.includes('AGENTS.md');
  const instructions = only ? 'CLAUDE.md' : 'AGENTS.md';
  const words = existsSync(join(dir, instructions)) ? text(join(dir, instructions)).split(/\s+/).filter(Boolean).length : 0;
  const values = {
    NAME: found.name, SLUG: found.name.toLowerCase().replace(/[^a-z0-9]+/g, '-'), BRANCH: found.branch,
    BASE: show(found.hasRemote ? `origin/${found.branch}` : found.branch), SETUP: show(plan.setup), STEPS: show(plan.steps), SOURCES: show(plan.sources),
    IGNORE: show(['**/node_modules/**', '**/dist/**', '**/vendor/**', '**/*.min.js', 'scripts/agent/engine/**', 'scripts/agent.mjs']),
    RULES: show(plan.rules), INSTRUCTIONS: show(instructions), MAX_WORDS: String(Math.max(1600, words)),
    VISIBLE: show(runnable ? plan.visible : []), VIEWPORTS: show(['desktop', 'mobile']), APP: runnable ? APP : '', CI_SETUP: plan.ci,
  };
  const render = (source) => text(join(ASSETS, 'templates', source)).replace(/(?<!\$)\{\{([A-Z_]+)\}\}\n?/g, (all, name) => {
    const value = values[name];
    if (value === undefined) fail(`Template ${source} uses an unknown value: ${name}`);
    return all.endsWith('\n') && value ? `${value}\n` : value + (all.endsWith('\n') && !['CI_SETUP', 'APP'].includes(name) ? '\n' : '');
  });
  const add = (target, source, exists = existsSync(join(dir, target))) => {
    if (exists) { kept.push(target); return; }
    mkdirSync(dirname(join(dir, target)), { recursive: true });
    writeFileSync(join(dir, target), render(source));
    added.push(target);
  };
  const addLine = (file, line, comment) => {
    const now = existsSync(join(dir, file)) ? text(join(dir, file)) : '';
    if (now.split('\n').some((entry) => entry.trim() === line)) return;
    writeFileSync(join(dir, file), `${now}${now && !now.endsWith('\n') ? '\n' : ''}${comment ? `# ${comment}\n` : ''}${line}\n`);
    added.push(`${file} (one line)`);
  };

  writeEngine(dir, engineFiles());
  added.push('scripts/agent.mjs', 'scripts/agent/engine/');
  add('scripts/agent/config.mjs', 'config.mjs');
  if (only) kept.push('CLAUDE.md'); else { add('AGENTS.md', 'AGENTS.md'); add('CLAUDE.md', 'CLAUDE.md'); }
  add('docs/agent-tooling.md', 'docs/agent-tooling.md');
  add('docs/testing.md', 'docs/testing.md');
  add('.github/pull_request_template.md', 'github/pull_request_template.md', found.existing.pullRequestTemplate.length > 0);
  if (found.existing.hooks.length) kept.push(...found.existing.hooks.slice(0, 3));
  else {
    add('.githooks/pre-commit', 'githooks/pre-commit');
    if (process.platform !== 'win32') chmodSync(join(dir, '.githooks/pre-commit'), 0o755);
    addLine('.gitattributes', '.githooks/* text eol=lf');
  }
  addLine('.gitignore', '.agent-work/', 'What scripts/agent.mjs writes');
  if (ci) {
    add('.github/workflows/check.yml', 'github/workflows/check.yml');
    add('.github/workflows/pull-request-rules.yml', 'github/workflows/pull-request-rules.yml');
    if (runnable) add('.github/workflows/proof-cleanup.yml', 'github/workflows/proof-cleanup.yml');
    if (tier === 'factory') add('.github/workflows/sweep.yml', 'github/workflows/sweep.yml');
  }
  if (runnable) add(`.agents/skills/run-${values.SLUG}/SKILL.md`, 'skill/SKILL.md');
  if (tier === 'factory') add('scripts/agent/evals/cases.mjs', 'evals/cases.mjs');
  return { added, kept, found };
}

export function upgrade(dir, { dryRun = false } = {}) {
  const manifest = json(join(dir, MANIFEST));
  if (!manifest) fail('There is no engine here. Use `install`.');
  const next = engineFiles();
  const result = { from: manifest.version, to: json(join(ASSETS, 'version.json')).version, updated: [], edited: [], removed: [] };
  const write = new Map();
  for (const [target, source] of next) {
    const file = join(dir, target);
    const wanted = hash(text(source));
    const now = existsSync(file) ? hash(text(file)) : null;
    if (now === wanted) continue;
    if (now && now !== manifest.files[target]) result.edited.push({ file: target, compare: `git diff --no-index "${target}" "${source}"` });
    else { write.set(target, source); result.updated.push(target); }
  }
  for (const [target, known] of Object.entries(manifest.files)) {
    if (next.has(target) || !existsSync(join(dir, target))) continue;
    if (hash(text(join(dir, target))) !== known) result.edited.push({ file: target, compare: 'no longer part of the engine' });
    else { result.removed.push(target); if (!dryRun) rmSync(join(dir, target)); }
  }
  if (!dryRun) writeEngine(dir, write);
  return result;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [command, ...args] = process.argv.slice(2);
  const tierAt = args.indexOf('--tier');
  const tier = tierAt >= 0 ? args[tierAt + 1] : undefined;
  const dir = resolve(args.find((arg, index) => !arg.startsWith('--') && index !== tierAt + 1 || (!arg.startsWith('--') && tierAt < 0)) ?? '.');
  if (!['inspect', 'install', 'upgrade'].includes(command)) fail('Usage: node scaffold.mjs inspect|install|upgrade [dir] [--tier core|runnable|factory] [--no-ci] [--dry-run]');
  if (git(dir, ['rev-parse', '--show-toplevel']) === null) fail(`${dir} is not a git repository. Run \`git init\` first.`);
  if (git(dir, ['rev-parse', '--show-prefix'])) fail('Give the top folder of the repository.');
  if (command === 'inspect') console.log(JSON.stringify(inspect(dir), null, 2));
  if (command === 'upgrade') console.log(JSON.stringify(upgrade(dir, { dryRun: args.includes('--dry-run') }), null, 2));
  if (command === 'install') {
    if (tier && !TIERS.includes(tier)) fail(`No tier "${tier}". Use: ${TIERS.join(', ')}`);
    const chosen = tier ?? inspect(dir).suggestedTier;
    const { added, kept } = install(dir, { tier: chosen, ci: !args.includes('--no-ci') });
    console.log(`Tier: ${chosen}\n\nAdded:\n${added.map((file) => `  ${file}`).join('\n')}`);
    if (kept.length) console.log(`\nKept as they are. Merge by hand what they lack:\n${kept.map((file) => `  ${file}`).join('\n')}`);
    console.log('\nNext: replace every TODO(agent-boilerplate), check scripts/agent/config.mjs, then run\n  node scripts/agent.mjs rules --write\n  node scripts/agent.mjs selftest\n  node scripts/agent.mjs check --all');
  }
}
