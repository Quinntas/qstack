#!/usr/bin/env node
// Install only into the selected agent's personal directory. A local skill is never lost: it is kept, or with --update
// moved to skills-backup first.
import { chmodSync, copyFileSync, cpSync, existsSync, lstatSync, mkdirSync,
  mkdtempSync, readFileSync, readdirSync, renameSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const root = fileURLToPath(new URL('.', import.meta.url));
const args = process.argv.slice(2);
const [agent, ...flags] = args;
const help = 'Usage: node install.mjs codex|claude|antigravity|both|all [--skills-only] [--update]\n' +
  '  both = Codex and Claude Code, all = all three agents\n' +
  '  --skills-only  skip the browser tools\n' +
  '  --update       replace installed skills that differ, after moving the old copy to skills-backup';
if (agent === '--help') {
  console.log(help);
  process.exit(0);
}
if (!['codex', 'claude', 'antigravity', 'both', 'all'].includes(agent) ||
    flags.some(flag => !['--skills-only', '--update'].includes(flag))) {
  console.error(help);
  process.exit(2);
}

const names = readdirSync(join(root, 'skills'), { withFileTypes: true })
  .filter(d => d.isDirectory() && existsSync(join(root, 'skills', d.name, 'SKILL.md')))
  .map(d => d.name).sort();

const targets = new Set();
if (['codex', 'both', 'all'].includes(agent)) targets.add(join(homedir(), '.agents'));
if (['claude', 'both', 'all'].includes(agent)) {
  targets.add(resolve(process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude')));
}
if (['antigravity', 'all'].includes(agent)) targets.add(join(homedir(), '.gemini', 'config'));

function present(path) {
  return !!lstatSync(path, { throwIfNoEntry: false });
}

/** Every file below a folder, in order. */
function tree(dir) {
  return readdirSync(dir, { recursive: true }).filter(file => statSync(join(dir, file)).isFile()).sort();
}
function same(a, b) {
  const files = tree(a);
  return files.join('\n') === tree(b).join('\n') && files.every(file => readFileSync(join(a, file)).equals(readFileSync(join(b, file))));
}

function installRuntime(home) {
  const tools = join(home, 'tools');
  const dest = join(tools, 'ui-proof');
  const manifest = join(root, 'runtime');
  if (present(dest)) {
    const lock = join(dest, 'package-lock.json');
    if (!existsSync(lock) || !readFileSync(lock).equals(readFileSync(join(manifest, 'package-lock.json'))) ||
        !existsSync(join(dest, 'node_modules', 'playwright', 'cli.js'))) {
      throw Error('Existing runtime differs or is incomplete. Preserved ' + dest +
        '. Review it separately or use --skills-only.');
    }
    console.log('Using existing runtime in ' + dest);
  } else {
    mkdirSync(tools, { recursive: true });
    const stage = mkdtempSync(join(tools, '.qstack-'));
    for (const file of ['package.json', 'package-lock.json']) {
      copyFileSync(join(manifest, file), join(stage, file));
    }
    console.log('Preparing browser tools in ' + stage);
    const options = { cwd: stage, stdio: 'inherit' };
    const npm = ['ci', '--ignore-scripts', '--legacy-peer-deps', '--no-audit', '--no-fund'];
    if (process.platform === 'win32') {
      // All arguments are constants. No user-supplied strings go through cmd.
      execFileSync('cmd.exe', ['/d', '/c', 'npm.cmd', ...npm], options);
    } else {
      execFileSync('npm', npm, options);
    }
    renameSync(stage, dest);
  }
  const cli = join(dest, 'node_modules', 'playwright', 'cli.js');
  execFileSync(process.execPath, [cli, 'install', 'chromium'], { cwd: dest, stdio: 'inherit' });
}

for (const home of targets) {
  if (!flags.includes('--skills-only')) installRuntime(home);
  const skills = join(home, 'skills');
  mkdirSync(skills, { recursive: true });
  const backup = join(home, 'skills-backup', new Date().toISOString().replace(/[:.]/g, '-'));
  let added = 0;
  let updated = 0;
  for (const name of names) {
    const dest = join(skills, name);
    const exists = present(dest);
    if (exists) {
      // A link points at somebody's own working copy.
      const link = lstatSync(dest).isSymbolicLink();
      const current = !link && same(join(root, 'skills', name), dest);
      if (link || current || !flags.includes('--update')) {
        console.log((current ? 'Up to date ' : 'Preserved ') + dest + (link ? ' (a link)' : ''));
        continue;
      }
      mkdirSync(backup, { recursive: true });
      renameSync(dest, join(backup, name));
      console.log('Updated ' + dest + '. The old copy is in ' + join(backup, name));
    }
    cpSync(join(root, 'skills', name), dest, { recursive: true, force: false, errorOnExist: true });
    if (name === 'babysit-pr' && process.platform !== 'win32') {
      chmodSync(join(dest, 'scripts', 'pr-wait'), 0o755);
    }
    if (exists) updated++; else added++;
  }
  console.log(skills + ' — ' + added + ' installed, ' + updated + ' updated, ' + (names.length - added - updated) + ' kept.');
}
