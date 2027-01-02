// The skills themselves, the installer, and the helper that reads transcripts.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { belongs, clean, typed } from '../skills/agent-boilerplate/scripts/corrections.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SKILLS = join(ROOT, 'skills');
const names = readdirSync(SKILLS);

test('every skill has a name, a description and links that work, and is in the README', () => {
  const readme = readFileSync(join(ROOT, 'README.md'), 'utf8');
  assert.match(readme, new RegExp(`^${names.length} skills for`, 'm'));
  for (const name of names) {
    const skill = readFileSync(join(SKILLS, name, 'SKILL.md'), 'utf8');
    assert.match(skill, new RegExp(`^---\\n(?:.*\\n)*?name: ${name}\\n`), name);
    assert.match(skill, /^description: \S/m, name);
    assert.ok(readme.includes(`skills/${name}/SKILL.md`), name);
  }
  const folder = join(SKILLS, 'agent-boilerplate');
  for (const file of ['SKILL.md', ...readdirSync(join(folder, 'references')).map((page) => `references/${page}`)]) {
    for (const [, link] of readFileSync(join(folder, file), 'utf8').matchAll(/\]\(([^)#\s]+)(?:#[^)]*)?\)/g)) {
      if (!link.includes('://')) assert.ok(existsSync(join(folder, dirname(file), link)), `${file} links to ${link}`);
    }
  }
});

test('--update replaces what differs, keeps the old copy, and leaves links alone', (t) => {
  const home = mkdtempSync(join(tmpdir(), 'qstack-home-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const install = (...args) => execFileSync(process.execPath, [join(ROOT, 'install.mjs'), 'codex', '--skills-only', ...args], { encoding: 'utf8', env: { ...process.env, HOME: home, USERPROFILE: home } });
  const skills = join(home, '.agents/skills');
  const mine = join(home, 'mine');
  mkdirSync(skills, { recursive: true });
  mkdirSync(mine);
  writeFileSync(join(mine, 'SKILL.md'), 'linked');
  symlinkSync(mine, join(skills, 'grilling'), 'junction');
  assert.match(install(), new RegExp(`${names.length - 1} installed, 0 updated, 1 kept`));
  writeFileSync(join(skills, 'file-pr/SKILL.md'), 'my own');
  assert.match(install(), /0 installed, 0 updated/);
  assert.equal(readFileSync(join(skills, 'file-pr/SKILL.md'), 'utf8'), 'my own');
  assert.match(install('--update'), /0 installed, 1 updated/);
  assert.match(readFileSync(join(skills, 'file-pr/SKILL.md'), 'utf8'), /^---\nname: file-pr/);
  const [backup] = readdirSync(join(home, '.agents/skills-backup'));
  assert.equal(readFileSync(join(home, '.agents/skills-backup', backup, 'file-pr/SKILL.md'), 'utf8'), 'my own');
  assert.equal(readFileSync(join(mine, 'SKILL.md'), 'utf8'), 'linked');
});

test('corrections keeps what a person typed, without credentials', () => {
  const codex = (text) => ({ type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text }] } });
  assert.equal(typed({ type: 'user', message: { content: 'not on mobile' } }), 'not on mobile');
  assert.equal(typed(codex('still wrong')), 'still wrong');
  for (const entry of [{ type: 'user', isMeta: true, message: { content: 'x' } }, { type: 'user', isSidechain: true, message: { content: 'x' } },
    { type: 'user', message: { content: [{ type: 'tool_result', content: 'x' }] } }, { type: 'assistant', message: { content: 'x' } },
    codex('<environment_context>x</environment_context>'), codex('# AGENTS.md instructions for C:/shop')]) assert.equal(typed(entry), null);
  assert.equal(clean(`use ghp_${'a1'.repeat(20)}\nand me@shop.com`), 'use [GitHub token] and [email]');
  const repo = { folders: ['c:/code/shop'], origin: 'git@github.com:acme/shop.git', also: ['worktrees/shop'] };
  assert.ok(belongs({ cwd: 'C:\\code\\shop\\src' }, repo));
  assert.ok(belongs({ cwd: '/else', remote: 'https://github.com/acme/shop' }, repo));
  assert.ok(belongs({ cwd: '/home/me/worktrees/shop/a1' }, repo));
  assert.ok(!belongs({ cwd: 'C:\\code\\shop-two' }, repo));
});
