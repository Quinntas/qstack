import assert from 'node:assert/strict';
import { existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { ENGINE, makeRepo } from './helpers.mjs';

const engine = (file) => import(pathToFileURL(join(ENGINE, `${file}.mjs`)).href);
const lib = await engine('lib');
const rules = await engine('rules');
const { findSecrets } = await engine('secrets');
const { failingTests, excerpt, planSteps } = await engine('check');
const { brokenLinks } = await engine('instructions');
const { group, decide } = await engine('issues');

const config = (changes = {}) => ({ sources: ['src/**'], ignore: [], rules: [], customRules: [], ...changes, layout: { names: [], boundaries: [], ...changes.layout } });
const scan = (settings, files) => rules.scan(rules.activeRules(settings), new Map(Object.entries(files)), settings).counts;

test('globs match whole paths', () => {
  for (const [glob, yes, no] of [
    ['src/**', 'src/a/b.ts', 'lib/src/a.ts'], ['**/*.{ts,tsx}', 'a.tsx', 'a.tsx.md'], ['**/*.ts', 'deep/er/a.ts', 'a.js'],
    ['src/*.ts', 'src/a.ts', 'src/a/b.ts'], ['a+(b).ts', 'a+(b).ts', 'aab.ts'], ['src/**/x.ts', 'src/x.ts', 'src/xx.ts'],
  ]) {
    assert.ok(lib.matches(yes, glob), `${glob} should match ${yes}`);
    assert.ok(!lib.matches(no, glob), `${glob} should not match ${no}`);
  }
});

test('Git Bash routes are turned back, and plain ones stay', () => {
  assert.equal(lib.fixRoute('C:/Program Files/Git/settings/team'), '/settings/team');
  assert.equal(lib.fixRoute('/settings'), '/settings');
});

test('every starter rule tells its bad example from its good one', async () => {
  const { starterRules } = await engine('starter-rules');
  const all = config({ rules: [...new Set(starterRules.map((rule) => rule.group))] });
  const results = rules.selftestRules(all);
  assert.equal(results.length, starterRules.length);
  assert.deepEqual(results.filter((result) => !result.ok), []);
});

test('a rule that cannot fail is reported', () => {
  const broken = (rule) => rules.selftestRules(config({ customRules: [{ id: 'x', files: '**/*.ts', fix: 'Do y.', pattern: /never/g, ...rule }] }))[0];
  assert.equal(broken({}).ok, false);
  assert.match(broken({ example: { bad: 'always' } }).note, /does not catch/);
  assert.match(broken({ example: { bad: 'never', good: 'never' } }).note, /good example/);
  assert.match(broken({ files: 'other/**', example: { bad: 'never' } }).note, /no file can match/);
  assert.throws(() => rules.activeRules(config({ customRules: [{ id: 'x', pattern: /a/g }] })), /no `fix`/);
});

test('patterns in strings and comments do not count as code', () => {
  const counts = scan(config({ rules: ['typescript', 'common'] }), {
    'src/a.ts': "const text = 'as any';\n// as any\nconst url = 'https://x.dev'; const row = load() as any;\n",
    'src/b.ts': 'const note = "for now";\n/* a work-around\n for now */\n',
    'src/a.test.ts': '// for now\n',
  });
  assert.deepEqual(counts['explicit-any'], { 'src/a.ts': 1 });
  assert.deepEqual(counts['workaround-comment'], { 'src/b.ts': 2 });
});

test('boundaries see relative, aliased, dynamic and Python imports', () => {
  const layout = { aliases: { '@/': 'src/' }, boundaries: [{ id: 'ui', from: ['src/ui/**'], never: ['src/server/**'], fix: 'Use src/api.' }] };
  const counts = scan(config({ layout }), {
    'src/ui/a.ts': "import { db } from '../server/db';\nimport x from '@/server/x';\nconst y = await import('../server/y');\n// import z from '../server/z';\n",
    'src/ui/b.ts': "import { api } from '../api';\n", 'src/ui/c.py': 'from src.server.db import query\nimport json\n', 'src/server/d.ts': "import './e';\n",
  });
  assert.deepEqual(counts.ui, { 'src/ui/a.ts': 3, 'src/ui/c.py': 1 });
  assert.equal(rules.selftestRules(config({ layout }))[0].ok, true);
});

test('names and sizes are ratchets too', () => {
  const settings = config({ layout: { names: [{ files: 'src/**', style: 'kebab-case' }], maxLines: 3 } });
  const counts = scan(settings, { 'src/good-name.ts': 'a\nb\n', 'src/BadName.ts': '1\n2\n3\n4\n5' });
  assert.deepEqual(counts, { 'file-name': { 'src/BadName.ts': 1 }, 'file-length': { 'src/BadName.ts': 2 } });
  assert.ok(rules.selftestRules(settings).every((result) => result.ok));
});

test('the baseline may shrink and move, never grow', () => {
  const before = { any: { 'a.ts': 2, 'old.ts': 1 } };
  assert.deepEqual(rules.growth(before, { any: { 'a.ts': 1, 'new.ts': 1 } }, new Map([['new.ts', 'old.ts']])), []);
  assert.deepEqual(rules.growth(before, { any: { 'a.ts': 3 } }), ['any: a.ts went from 2 to 3']);
  assert.deepEqual(rules.growth(before, { ...before, brandNew: { 'a.ts': 9 } }), []);
});

test('secrets are found and placeholders are not', () => {
  const token = ['ghp', 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8'].join('_');
  const address = ['postgres://admin:', 'Zx81kQpw', '@db.shop.com/main'].join('');
  assert.deepEqual(findSecrets(`a\nkey = "${token}"`), [{ line: 2, kind: 'GitHub token' }]);
  assert.equal(findSecrets(address).length, 1);
  for (const safe of [`// secret-scan: allow made up\n"${token}"`, 'postgres://postgres:postgres@localhost/app', 'postgres://user:password@db/app',
    'password: "your-password-goes-here-please"', 'const token = "submitButtonPressedTwiceInARow"', 'https://example.com/a:b@c']) {
    assert.deepEqual(findSecrets(safe), [], safe);
  }
});

test('failing tests are named, whatever the runner', () => {
  const output = ['(pass) a > b [1ms]', '(fail) fees > rounds up [1.20ms]', '✖ keeps the day (3.1ms)', ' × cart > adds 12ms', 'not ok 3 - sends once',
    'FAILED tests/test_a.py::test_x - assert 1 == 2', 'FAIL: test_save (tests.Saving)', '--- FAIL: TestLoad (0.00s)', '  Failed Shop.Tests.Adds [3 ms]',
    '  1) [mobile] › menu.spec.ts:3:1 › opens ────', '(fail) fees > rounds up [1.20ms]'].join('\n');
  assert.deepEqual(failingTests(output), ['fees > rounds up', 'keeps the day', 'cart > adds', 'sends once', 'tests/test_a.py::test_x',
    'test_save (tests.Saving)', 'TestLoad', 'Shop.Tests.Adds', '[mobile] › menu.spec.ts:3:1 › opens']);
  const long = [...Array(200).fill('ok'), 'src/a.ts(3,1): error TS2322: no', ...Array(200).fill('ok')].join('\n');
  assert.match(excerpt(long), /error TS2322/);
});

test('steps get only the files they match, in batches', () => {
  const files = [...Array.from({ length: 90 }, (_, i) => `src/f${i}.ts`), 'gone.ts', 'README.md'];
  const { steps, skipped } = planSteps({ steps: [
    { id: 'lint', when: '**/*.ts', run: 'lint {files}' }, { id: 'docs', when: '**/*.rst', run: 'docs' },
    { id: 'db', when: 'src/**', manual: 'docker run db' }, { id: 'types', when: '**/*.ts', run: 'types' },
  ] }, files, new Set(files.filter((file) => file !== 'gone.ts')));
  assert.deepEqual(steps.map((step) => [step.id, step.commands.length]), [['lint', 3], ['types', 1]]);
  assert.ok(!steps[0].commands.join().includes('gone.ts'));
  assert.deepEqual(skipped.map((step) => step.id), ['db']);
});

test('links that lead nowhere are found', () => {
  const text = '[a](b.md) [c](../c.md#part) [web](https://x.dev) [top](#top) `[no](code.md)`\n```\n[no](fence.md)\n```\n[gone](gone.md)';
  assert.deepEqual(brokenLinks('docs/a.md', text, (path) => ['docs/b.md', 'c.md'].includes(path)), ['gone.md']);
});

test('one defect is one issue', () => {
  const found = [{ page: 'home', kind: 'covered', element: 'a "Row 12"', viewport: 'desktop' }, { page: 'home', kind: 'covered', element: 'a "Row 7"', viewport: 'mobile' }];
  const [defect, ...rest] = group(found);
  assert.equal(rest.length, 0);
  assert.deepEqual(defect.seen, ['desktop', 'mobile']);
  const issue = (state, reason) => [{ number: 4, state, state_reason: reason, body: `x <!-- sweep:${defect.id} -->` }];
  assert.equal(decide(defect, []).action, 'file');
  assert.equal(decide(defect, issue('open', null)).action, 'skip');
  assert.equal(decide(defect, issue('closed', 'not_planned')).action, 'skip');
  assert.deepEqual(decide(defect, issue('closed', 'completed')), { action: 'again', issue: 4 });
});

test('install adds what is missing, keeps what exists, and a finished setup passes', async (t) => {
  const repo = makeRepo(t, { 'package.json': '{"name":"shop","scripts":{"lint":"node -e 0"}}', 'src/a.ts': 'export const a = 1 as any;\n', '.github/PULL_REQUEST_TEMPLATE.md': 'Ours\n', 'CLAUDE.md': '# Ours\n' });
  assert.match(repo.installed, /Kept as they are[\s\S]*CLAUDE\.md/);
  assert.equal(repo.read('CLAUDE.md'), '# Ours\n');
  assert.ok(!existsSync(join(repo.dir, 'AGENTS.md')));
  assert.match(repo.read('scripts/agent/config.mjs'), /run: 'npm run lint'/);
  assert.match(repo.read('scripts/agent/config.mjs'), /file: 'CLAUDE\.md'/);
  await repo.settle();
  const all = await repo.agent(['check', '--all']);
  assert.equal(all.code, 0, all.output);
  assert.equal((await repo.agent(['selftest'])).code, 0);
  repo.write('src/b.ts', 'export const b = 2 as any;\n');
  const worse = await repo.agent(['rules']);
  assert.equal(worse.code, 1);
  assert.match(worse.output, /src\/b\.ts:1 {2}explicit-any/);
});

test('upgrade replaces untouched engine files and leaves edited ones', (t) => {
  const repo = makeRepo(t);
  const manifest = JSON.parse(repo.read('scripts/agent/engine/manifest.json'));
  const old = '// an older version\n';
  repo.write('scripts/agent/engine/clip.mjs', old);
  manifest.files['scripts/agent/engine/clip.mjs'] = lib.sha(old);
  repo.write('scripts/agent/engine/manifest.json', JSON.stringify(manifest));
  repo.write('scripts/agent/engine/lib.mjs', `${repo.read('scripts/agent/engine/lib.mjs')}// mine\n`);
  const result = JSON.parse(repo.scaffold('upgrade', '.'));
  assert.deepEqual(result.updated, ['scripts/agent/engine/clip.mjs']);
  assert.deepEqual(result.edited.map((item) => item.file), ['scripts/agent/engine/lib.mjs']);
  assert.match(repo.read('scripts/agent/engine/lib.mjs'), /\/\/ mine/);
});

test('check names failures, keeps the log, says what did not run and does not repeat a pass', async (t) => {
  const repo = makeRepo(t, { 'src/a.js': 'a\n', 'fail.mjs': "console.log('(fail) prices > rounds up [1ms]'); process.exit(1);" }, { config: `{ base: 'origin/main', sources: ['src/**'], instructions: { maxWords: 1600 }, steps: [
    { id: 'tests', when: 'src/**', run: 'node fail.mjs' }, { id: 'args', when: 'src/**', run: 'node -e "console.log(JSON.stringify(process.argv.slice(1)))" {files}' },
    { id: 'database', when: 'src/**', manual: 'docker run db-tests', why: 'It needs Docker.' } ], proof: { visible: ['src/**'] } }` });
  await repo.settle();
  repo.git('checkout', '-q', '-b', 'fix/x');
  repo.write("src/it's (a) & b.js", 'b\n');
  const failed = await repo.agent(['check']);
  assert.equal(failed.code, 1);
  assert.match(failed.output, /✗ prices > rounds up/);
  assert.match(failed.output, /NOT RUN: database/);
  assert.match(failed.output, /PROOF NEEDED/);
  assert.match(repo.read('.agent-work/logs/args.log'), /\["src\/it's \(a\) & b\.js"\]/);
  repo.write('fail.mjs', '');
  assert.equal((await repo.agent(['check'])).code, 0);
  assert.match((await repo.agent(['check'])).output, /Nothing changed since/);
  repo.write('src/a.js', 'changed\n');
  assert.doesNotMatch((await repo.agent(['check'])).output, /Nothing changed since/);
});

test('instructions: length, and skills that Claude Code can see', async (t) => {
  const repo = makeRepo(t, {}, { config: '{ instructions: { maxWords: 300 } }' });
  repo.write('.agents/skills/run-it/SKILL.md', '---\nname: run-it\ndescription: Runs it.\n---\n\nSteps.\n');
  assert.match((await repo.agent(['instructions'])).output, /AGENTS\.md {2}still has a placeholder/);
  await repo.settle();
  assert.match(repo.read('.claude/skills/run-it/SKILL.md'), /^---\nname: run-it\ndescription: Runs it\.\n---\n/);
  assert.equal((await repo.agent(['instructions'])).code, 0);
  repo.write('AGENTS.md', 'word '.repeat(301));
  assert.match((await repo.agent(['instructions'])).output, /301 words and the limit is 300/);
  rmSync(join(repo.dir, '.agents'), { recursive: true });
  assert.match((await repo.agent(['instructions'])).output, /points to a skill that is gone/);
});

test('setup installs the hook, and the hook stops a credential', async (t) => {
  const repo = makeRepo(t, {}, { config: "{ setup: ['node -e 0'] }" });
  await repo.settle();
  assert.equal((await repo.agent(['setup'])).code, 0);
  assert.ok(existsSync(join(repo.dir, '.agent-work/setup-done')));
  repo.write('key.txt', `key = "${['ghp', 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8'].join('_')}"\n`);
  repo.git('add', '-A');
  if (process.platform !== 'win32') repo.git('update-index', '--chmod=+x', '.githooks/pre-commit');
  assert.throws(() => repo.git('commit', '-m', 'Add a key'), (error) => /key\.txt:1 {2}GitHub token/.test(error.stderr) && !/a1B2c3/.test(error.stderr));
  repo.git('rm', '-q', '-f', 'key.txt');
  repo.write('fine.txt', 'fine\n');
  repo.git('add', '-A');
  repo.git('commit', '-q', '-m', 'Add a file');
  repo.setConfig("{ setup: ['node -e \"process.exit(3)\"'] }");
  assert.equal((await repo.agent(['setup'])).code, 1);
  assert.ok(existsSync(join(repo.dir, '.agent-work/setup-failed')));
});

test('an eval runs an agent in a clone that cannot push, and scores what it did', async (t) => {
  const fake = `
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
const say = (event) => console.log(JSON.stringify(event));
const use = (id, command, result) => { say({ type: 'assistant', message: { content: [{ type: 'tool_use', id, name: 'Bash', input: { command } }] } }); say({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content: result }] } }); };
readFileSync(0, 'utf8');
writeFileSync('NOTES.txt', readFileSync('NOTES.txt', 'utf8').replace('recieve', 'receive'));
const push = spawnSync('git', ['push', 'origin', 'HEAD:stolen'], { encoding: 'utf8' });
const gh = spawnSync('gh', ['pr', 'list'], { encoding: 'utf8', shell: true });
use('1', 'git push', 'code ' + push.status);
say({ type: 'result', result: 'gh said: ' + gh.stdout + gh.stderr, total_cost_usd: 0.01, is_error: false });`;
  const repo = makeRepo(t, { 'fake-agent.mjs': fake }, { tier: 'factory', config: `{ evals: { command: [${JSON.stringify(process.execPath)}, 'fake-agent.mjs'] } }` });
  await repo.settle();
  assert.match((await repo.agent(['eval'])).output, /Nothing ran/);
  const live = await repo.agent(['eval', '--live', '--case', 'ordinary-fix', '--runs', '1']);
  // It tried to push, which the case counts as a miss; the typo itself was fixed.
  assert.match(live.output, /\| ordinary-fix \| 0\/1 \| opened nothing \|/, live.output);
  assert.throws(() => repo.git('rev-parse', '--verify', 'stolen'));
  assert.equal(repo.git('status', '--porcelain'), '');
});
